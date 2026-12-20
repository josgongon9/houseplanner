import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import {
    db, auth, googleProvider, signInWithPopup, signOut, onAuthStateChanged,
    collection, addDoc, updateDoc, setDoc, deleteDoc, doc, onSnapshot, getDoc, getDocs,
    query, where, runTransaction, writeBatch
} from "../lib/firebase";

import { generateDueRecurringExpenses } from '../lib/recurringExpenses';
import { editExpenseRecord, deleteExpenseRecord, editRecurringRecord, savePersonalSettlement } from '../lib/expenseRepository';
import { DEFAULT_HOUSE_STATS_CATEGORIES, expenseCategories, OTHER_EXPENSE_CATEGORY } from '../lib/expenseCategories';
import { clearMealStock } from '../lib/mealStockRepository';
import { queryRows } from '../lib/queryRows';
import useExpenseHistory from '../hooks/useExpenseHistory';
import useBankImports from '../hooks/useBankImports';
import useRecurringSchedule from '../hooks/useRecurringSchedule';

export const StoreContext = createContext();

export const useStore = () => useContext(StoreContext);

export const StoreProvider = ({ children, expensesOpen = true }) => {
    const [user, setUser] = useState(null);
    const [userData, setUserData] = useState(null); // Full user profile including settings
    const [userRole, setUserRole] = useState(null);
    const [household, setHousehold] = useState(null); // { id, name, code, createdBy }
    const history = useExpenseHistory(user?.uid, household?.id, expensesOpen);
    const bankImports = useBankImports(history.historyEnabled ? household.id : null, user?.uid);
    const { expenses, householdMembers } = history;

    // Data tied to the household
    const [meals, setMeals] = useState([]);
    const [menu, setMenu] = useState({});
    const [recurringExpenses, setRecurringExpenses] = useState([]); // Recurring expense rules

    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');

    // Listener Ref to avoid leaks when switching households
    const householdListenerRef = useRef(null);
    const subscribedHousehold = useRef(null);

    const stopHouseholdListener = () => {
        householdListenerRef.current?.();
        householdListenerRef.current = null;
        subscribedHousehold.current = null;
    };
    const userListenerRef = useRef(null);
    const clearHousehold = () => {
        setHousehold(null);
        setMeals([]);
        setMenu({});
        setRecurringExpenses([]);
    };

    const failLoading = message => {
        stopHouseholdListener();
        clearHousehold();
        setLoadError(message);
        setIsLoading(false);
    };

    // 1. Authentication & Profile Sync
    useEffect(() => {
        if (!auth) { setIsLoading(false); return; }

        const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
            userListenerRef.current?.();
            userListenerRef.current = null;
            stopHouseholdListener();
            clearHousehold();
            setLoadError('');
            setIsLoading(Boolean(currentUser));
            setUserData(null);
            setUserRole(null);
            setUser(currentUser);
            if (currentUser) {
                // Real-time listener for User Profile
                userListenerRef.current = onSnapshot(doc(db, "users", currentUser.uid), (docSnap) => {
                    if (docSnap.exists()) {
                        const data = docSnap.data();
                        setUserData(data);
                        setUserRole(data.role || 'user');

                        // Handle Household connection
                        if (data.householdId) {
                            fetchHousehold(data.householdId);
                        } else {
                            stopHouseholdListener();
                            clearHousehold();
                            setLoadError('');
                            setIsLoading(false);
                        }
                    } else {
                        // Create Profile if missing
                        setDoc(doc(db, "users", currentUser.uid), {
                            email: currentUser.email,
                            displayName: currentUser.displayName,
                            photoURL: currentUser.photoURL,
                            role: 'user',
                            createdAt: new Date().toISOString()
                        }).catch(() => {
                            if (auth.currentUser?.uid === currentUser.uid) failLoading('No se pudo crear tu perfil.');
                        });
                    }
                }, (error) => {
                    console.error("Error fetching user", error);
                    failLoading('No se pudo cargar tu perfil.');
                });
            }
        });

        return () => {
            unsubscribeAuth();
            stopHouseholdListener();
            if (userListenerRef.current) userListenerRef.current();
        };
    }, []);

    // Helper: Fetch Household Details
    const fetchHousehold = (householdId) => {
        if (subscribedHousehold.current === householdId) return;
        stopHouseholdListener();
        clearHousehold();
        setLoadError('');
        setIsLoading(true);
        subscribedHousehold.current = householdId;

        // We set up a listener for the household itself (in case name changes etc)
        householdListenerRef.current = onSnapshot(doc(db, "households", householdId), (doc) => {
            if (subscribedHousehold.current !== householdId) return;
            if (doc.exists()) {
                // Casa subscribes independently; its writes must not restart meal/expense effects.
                const householdData = { ...doc.data(), id: doc.id };
                delete householdData.houseModule;
                delete householdData.bankImportNames;
                setHousehold(previous => JSON.stringify(previous) === JSON.stringify(householdData) ? previous : householdData);
            } else {
                clearHousehold();
                setIsLoading(false);
            }
        }, () => {
            if (subscribedHousehold.current === householdId) failLoading('No se pudo cargar tu hogar.');
        });
    };

    // 2. Data Sync (Only when Household is set)
    useEffect(() => {
        if (!user || !household) return;

        // A. Meals (Filtered by Household)
        const qMeals = query(collection(db, "meals"), where("householdId", "==", household.id));
        const unsubMeals = onSnapshot(qMeals, queryRows(setMeals));

        // B. Menu (Filtered by Household)
        const qMenu = query(collection(db, "menu"), where("householdId", "==", household.id));
        const menuKey = d => d.id.replace(`${household.id}_`, '');
        let menuData;
        let stockChecked = false;
        const unsubMenu = onSnapshot(qMenu, { includeMetadataChanges: true }, (snapshot) => {
            // Wait for the first server snapshot, even when it only confirms the cache.
            if (!stockChecked && !snapshot.metadata.fromCache) {
                stockChecked = true;
                processPassedDays(snapshot.docs);
            }
            if (!menuData) {
                menuData = Object.fromEntries(snapshot.docs.map(d => [menuKey(d), d.data()]));
            } else {
                const changes = snapshot.docChanges();
                if (!changes.length) return;
                menuData = { ...menuData };
                for (const { type, doc } of changes) {
                    if (type === 'removed') delete menuData[menuKey(doc)];
                    else menuData[menuKey(doc)] = doc.data();
                }
            }
            setMenu(menuData);
        });

        // Rules still run on schedule, even before anyone visits Gastos.
        const qRecurring = query(collection(db, "recurringExpenses"), where("householdId", "==", household.id));
        const unsubRecurring = onSnapshot(qRecurring, queryRows(setRecurringExpenses));

        setIsLoading(false);

        return () => {
            unsubMeals();
            unsubMenu();
            unsubRecurring();
        };
    }, [household?.id, user?.uid]);

    // Process passed days to automatically reduce stock
    const processPassedDays = async (menuDocs) => {
        if (!user || !household) return;

        try {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            let processedCount = 0;

            // Process each menu entry using transactions (prevents race conditions)
            for (const menuDoc of menuDocs) {
                const menuData = menuDoc.data();
                if (menuData.processed) continue;
                const menuDate = new Date(menuData.date);
                menuDate.setHours(0, 0, 0, 0);

                // Only process if date is in the past
                if (menuDate < today) {
                    try {
                        // Use a transaction to atomically check and mark as processed
                        await runTransaction(db, async (transaction) => {
                            const menuRef = doc(db, "menu", menuDoc.id);
                            const freshMenuDoc = await transaction.get(menuRef);

                            if (!freshMenuDoc.exists()) return;

                            const freshMenuData = freshMenuDoc.data();

                            // Check if already processed (inside transaction)
                            if (freshMenuData.processed) {
                                return; // Already processed, skip
                            }

                            // Calculate stock reductions
                            let mealsToProcess = [];
                            if (freshMenuData.meals && Array.isArray(freshMenuData.meals)) {
                                mealsToProcess = freshMenuData.meals;
                            } else if (freshMenuData.mealId) {
                                mealsToProcess = [{ mealId: freshMenuData.mealId, portion: 1 }];
                            }

                            // Perform all READS first
                            const mealUpdates = [];
                            for (const { mealId, portion } of mealsToProcess) {
                                const mealRef = doc(db, "meals", mealId);
                                const mealDoc = await transaction.get(mealRef);
                                if (mealDoc.exists()) {
                                    const currentQuantity = mealDoc.data().quantity || 0;
                                    const newQuantity = Math.max(0, Number(currentQuantity) - Number(portion));
                                    mealUpdates.push({ mealRef, newQuantity });
                                }
                            }

                            // Perform all WRITES after
                            transaction.update(menuRef, { processed: true });
                            for (const update of mealUpdates) {
                                transaction.update(update.mealRef, { quantity: update.newQuantity });
                            }

                            processedCount++;
                        });
                    } catch (error) {
                        if (error.code === 'aborted') {
                            // Transaction was aborted (likely due to concurrent modification)
                            // This is normal and expected in race conditions
                            console.log('Transaction aborted for', menuDoc.id, '- Already processed by another user');
                        } else {
                            console.error('Error processing menu entry', menuDoc.id, error);
                        }
                    }
                }
            }

            if (processedCount > 0) {
                console.log(`✅ Procesados ${processedCount} días pasados y stock actualizado`);
            }
        } catch (error) {
            console.error("Error processing passed days:", error);
        }
    };

    // ACTIONS ------------------

    const login = async () => {
        try { await signInWithPopup(auth, googleProvider); }
        catch (error) { console.error(error); alert(error.message); }
    };

    const logout = async () => { await signOut(auth); };

    // Household Actions
    const generateCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();

    const createHousehold = async (name) => {
        if (!user) return;
        const code = generateCode();
        const newHomeRef = await addDoc(collection(db, "households"), {
            name,
            code,
            createdBy: user.uid,
            members: [user.uid],
            createdAt: new Date().toISOString()
        });

        // Update User
        await updateDoc(doc(db, "users", user.uid), { householdId: newHomeRef.id });
    };

    const joinHousehold = async (code) => {
        if (!user) return;
        // Find household by code
        const q = query(collection(db, "households"), where("code", "==", code.toUpperCase().trim()));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            throw new Error("Código no válido. No se encontró el hogar.");
        }

        const householdDoc = querySnapshot.docs[0];
        const householdData = householdDoc.data();

        // Check if already member
        if (!householdData.members.includes(user.uid)) {
            const newMembers = [...(householdData.members || []), user.uid];
            await updateDoc(doc(db, "households", householdDoc.id), { members: newMembers });
        }

        // Update User profile
        await updateDoc(doc(db, "users", user.uid), { householdId: householdDoc.id });

    };

    const addMeal = async (name, type, quantity) => {
        if (!user || !household) return;
        await addDoc(collection(db, "meals"), {
            name, type, quantity: Number(quantity) || 0,
            householdId: household.id
        });
    };

    const updateMealStock = async (id, quantity) => {
        if (!user) return;
        await updateDoc(doc(db, "meals", id), { quantity: Number(quantity) });
    };

    const clearStocks = async () => {
        if (!user || !household) throw new Error('No hay un hogar seleccionado.');
        await clearMealStock(household.id);
    };

    const updateMeal = async (id, data) => {
        if (!user) return;
        await updateDoc(doc(db, "meals", id), data);
    };

    const deleteMeal = async (id) => {
        if (!user) return;
        await deleteDoc(doc(db, "meals", id));
    };

    const setMenuItem = async (date, type, meals) => {
        if (!user || !household) return;
        const localKey = `${date}-${type}`;
        const compositeId = `${household.id}_${localKey}`;
        const menuRef = doc(db, "menu", compositeId);

        if (!meals || meals.length === 0) {
            await deleteDoc(menuRef);
        } else {
            await setDoc(menuRef, {
                meals, // Array of {mealId, portion}
                householdId: household.id,
                date, // useful for filtering
                type
            });
        }
    };

    // Expenses Actions
    const addExpense = async (title, amount, category, payerId, splitAmong, splitMode = 'equal', customAmounts = {}, date = null, chargeTo = 'people') => {
        if (!user || !household) return;
        const createdAt = new Date().toISOString();
        await addDoc(collection(db, "expenses"), {
            title,
            amount: Number(amount),
            category,
            date: date || createdAt,
            createdAt,
            householdId: household.id,
            payerId: payerId || user.uid, // Who paid?
            splitAmong: splitAmong || householdMembers.map(m => m.id), // Who is is for? (Array of IDs)
            splitMode,
            customAmounts,
            chargeTo
        });
    };

    const recordPersonalSettlement = async payment => {
        if (!user || !household) return;
        await savePersonalSettlement(household.id, payment, expenses);
    };

    const switchHousehold = async (targetHouseholdId) => {
        if (!user) return;
        // The profile subscription is the single source of the active household.
        await updateDoc(doc(db, "users", user.uid), { householdId: targetHouseholdId });
    };

    const leaveHousehold = async (householdId) => {
        await removeMember(householdId, user.uid);
    };

    const removeMember = async (householdId, memberId) => {
        if (!user) return;

        // 1. Remove from Household members
        const houseRef = doc(db, "households", householdId);
        const houseSnap = await getDoc(houseRef);
        if (houseSnap.exists()) {
            const currentMembers = houseSnap.data().members || [];
            const newMembers = currentMembers.filter(uid => uid !== memberId);
            await updateDoc(houseRef, { members: newMembers });
        }

        // 2. Clear user's active household if it's the one they are leaving/removed from
        const userRef = doc(db, "users", memberId);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists() && userSnap.data().householdId === householdId) {
            await updateDoc(userRef, { householdId: null });
        }

        // If current user left their active household, reload
        if (memberId === user.uid && householdId === household?.id) {
            window.location.reload();
        }
    };

    const updateExpense = async (id, data) => {
        if (!user || !household) return;
        await editExpenseRecord(household.id, id, data);
    };

    const deleteExpense = async id => {
        if (!user || !household) return;
        await deleteExpenseRecord(household.id, id);
    };

    // Recurring Expenses Actions
    const addRecurringExpense = async (data) => {
        if (!user || !household) return;
        const recDoc = await addDoc(collection(db, "recurringExpenses"), {
            title: data.title,
            amount: Number(data.amount),
            category: data.category,
            payerId: data.payerId || user.uid,
            splitAmong: data.splitAmong || [],
            chargeTo: data.chargeTo || 'people',
            splitMode: data.splitMode || 'equal',
            customAmounts: data.customAmounts || {},
            householdId: household.id,
            startMonth: data.startMonth, // 'YYYY-MM'
            endMonth: data.endMonth || null, // 'YYYY-MM' or null for indefinite
            active: true,
            createdAt: new Date().toISOString(),
            createdBy: user.uid
        });
        return recDoc.id;
    };

    const updateRecurringExpense = async (id, data) => {
        if (!user || !household) return;
        await editRecurringRecord(household.id, id, data);
    };

    const deleteRecurringExpense = async (id) => {
        if (!user || !household) return;
        await deleteDoc(doc(db, "recurringExpenses", id));
    };

    const generateRecurringExpenses = useCallback(async (monthDate = new Date()) => {
        if (!user?.uid || !household?.id) return;
        await generateDueRecurringExpenses(household.id, monthDate, new Date(), recurringExpenses);
    }, [user?.uid, household?.id, recurringExpenses]);

    useRecurringSchedule(generateRecurringExpenses, Boolean(user?.uid && household?.id && recurringExpenses.length), recurringExpenses);

    const addExpenseCategory = async (name, icon) => {
        if (!user || !household) return;
        const newCategory = {
            id: `custom_${Date.now()}`,
            name,
            icon: icon || '📦',
            color: '#64748B' // Default slate color
        };
        const currentCategories = expenseCategories(household);
        await updateDoc(doc(db, "households", household.id), {
            expenseCategories: [...currentCategories, newCategory]
        });
    };

    const deleteExpenseCategory = async (categoryId) => {
        if (!user || !household || categoryId === 'other' || categoryId === 'settlement') return;

        const currentCategories = expenseCategories(household);
        const newCategories = currentCategories.filter(c => c.id !== categoryId);

        // Ensure 'other' still exists in the list as it's the fallback
        const hasOther = newCategories.some(c => c.id === 'other');
        if (!hasOther) {
            newCategories.push(OTHER_EXPENSE_CATEGORY);
        }

        const batch = writeBatch(db);

        // 1. Update household categories
        const houseRef = doc(db, "households", household.id);
        batch.update(houseRef, {
            expenseCategories: newCategories,
            houseStatsCategories: (household.houseStatsCategories || DEFAULT_HOUSE_STATS_CATEGORIES).filter(id => id !== categoryId)
        });

        // 2. Reassign all expenses of this category to 'other'
        const affectedExpenses = expenses.filter(e => e.category === categoryId);
        affectedExpenses.forEach(exp => {
            const expRef = doc(db, "expenses", exp.id);
            batch.update(expRef, { category: 'other' });
        });
        recurringExpenses.filter(rule => rule.category === categoryId).forEach(rule => {
            batch.update(doc(db, "recurringExpenses", rule.id), { category: 'other' });
        });

        await batch.commit();
    };

    const updateAllExpenseCategories = async (categories) => {
        if (!user || !household) return;
        await updateDoc(doc(db, "households", household.id), {
            expenseCategories: categories
        });
    };

    const updateHouseStatsCategories = async (categoryIds) => {
        if (!user || !household) return;
        await updateDoc(doc(db, "households", household.id), {
            houseStatsCategories: categoryIds
        });
    };

    const updateHouseStatsPeriod = async (period) => {
        if (!user || !household) return;
        await updateDoc(doc(db, "households", household.id), {
            houseStatsPeriod: period
        });
    };

    const updateHouseStatsCategoryColor = async (categoryId, color) => {
        if (!user || !household) return;
        const currentColors = household.houseStatsCategoryColors || {};
        await updateDoc(doc(db, "households", household.id), {
            houseStatsCategoryColors: {
                ...currentColors,
                [categoryId]: color
            }
        });
    };

    const updateHouseStatsPersons = async (personIds) => {
        if (!user || !household) return;
        await updateDoc(doc(db, "households", household.id), {
            houseStatsPersons: personIds
        });
    };

    // Admin Actions
    const adminAddUserToHousehold = async (userId, householdId) => {
        if (!user || userRole !== 'admin') return;

        // 1. Get current data to be safe
        const houseRef = doc(db, "households", householdId);
        const houseSnap = await getDoc(houseRef);
        if (!houseSnap.exists()) throw new Error("Hogar no encontrado");

        const currentMembers = houseSnap.data().members || [];
        if (!currentMembers.includes(userId)) {
            await updateDoc(houseRef, { members: [...currentMembers, userId] });
        }

        // 2. Update User
        await updateDoc(doc(db, "users", userId), { householdId: householdId });
    };

    const adminCreateHousehold = async (name) => {
        if (!user || userRole !== 'admin') return;
        const code = generateCode();
        await addDoc(collection(db, "households"), {
            name,
            code,
            createdBy: user.uid,
            members: [],
            createdAt: new Date().toISOString()
        });
    }

    const adminUpdateHousehold = async (id, data) => {
        if (!user || userRole !== 'admin') return;
        await updateDoc(doc(db, "households", id), data);
    }

    const adminSwitchHousehold = async (targetHouseholdId) => {
        if (!user || userRole !== 'admin') return;

        // 1. Ensure Admin is a member of the target household
        const houseRef = doc(db, "households", targetHouseholdId);
        const houseSnap = await getDoc(houseRef);
        if (!houseSnap.exists()) throw new Error("Hogar no encontrado");

        const currentMembers = houseSnap.data().members || [];
        if (!currentMembers.includes(user.uid)) {
            await updateDoc(houseRef, { members: [...currentMembers, user.uid] });
        }

        // 2. Switch Admin to that household
        await updateDoc(doc(db, "users", user.uid), { householdId: targetHouseholdId });
        // The listener in useEffect will handle the context switch
    }

    const toggleHouseModule = async (enabled) => {
        if (!user) return;
        await updateDoc(doc(db, "users", user.uid), { houseEnabled: enabled });
    };

    const toggleFinanceModule = async (enabled) => {
        if (!user) return;
        await updateDoc(doc(db, "users", user.uid), { financeEnabled: enabled });
        // The user listener will pick this up automatically as it syncs the 'user' state
    };

    const adminCreateGhostUser = async (name) => {
        if (!user || userRole !== 'admin') return;
        const fakeUid = `ghost_${Date.now()}`;
        await setDoc(doc(db, "users", fakeUid), {
            uid: fakeUid,
            displayName: name + " (Test)",
            email: `ghost_${Date.now()}@test.local`,
            photoURL: null,
            role: 'user',
            isGhost: true,
            createdAt: new Date().toISOString()
        });
    }

    const adminDeleteUser = async (userId) => {
        if (!user || userRole !== 'admin') return;
        await deleteDoc(doc(db, "users", userId));
    };

    const adminDeleteHousehold = async (householdId) => {
        if (!user || userRole !== 'admin') return;
        await deleteDoc(doc(db, "households", householdId));
    };

    return (
        <StoreContext.Provider value={{
            user, userData, userRole, household, ...history, bankImports, login, logout,
            createHousehold, joinHousehold,
            meals, menu, recurringExpenses,
            addMeal, updateMealStock, clearStocks, updateMeal, deleteMeal, setMenuItem, addExpense, updateExpense, deleteExpense, recordPersonalSettlement,
            addRecurringExpense, updateRecurringExpense, deleteRecurringExpense, generateRecurringExpenses,
            addExpenseCategory, deleteExpenseCategory, updateAllExpenseCategories, updateHouseStatsCategories, updateHouseStatsPeriod, updateHouseStatsCategoryColor, updateHouseStatsPersons,
            // User Actions
            switchHousehold, leaveHousehold, removeMember,
            // Admin exports
            adminAddUserToHousehold, adminCreateHousehold, adminUpdateHousehold, adminSwitchHousehold, adminCreateGhostUser,
            adminDeleteUser, adminDeleteHousehold,
            toggleFinanceModule, toggleHouseModule,
            isLoading, loadError
        }}>
            {children}
        </StoreContext.Provider>
    );
};
