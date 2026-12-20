import React, { useState } from 'react';
import { addDays, format, startOfWeek, subMonths } from 'date-fns';
import { useLocation } from 'react-router-dom';
import PaletteBar from './PaletteBar';
import { StoreContext } from '../context/StoreContext';
import { exampleFinances } from './exampleFinances';

const Admin = React.lazy(() => import('../pages/Admin'));
const Expenses = React.lazy(() => import('../pages/Expenses'));
const Finances = React.lazy(() => import('../pages/Finances'));
const HouseWorkspace = React.lazy(() => import('../pages/House').then(module => ({ default: module.HouseWorkspace })));
const Meals = React.lazy(() => import('../pages/Meals'));
const Planner = React.lazy(() => import('../pages/Planner'));
const Profile = React.lazy(() => import('../pages/Profile'));

const MEALS = [
    { id: 'pasta', name: 'Pasta con tomates asados', type: 'both', quantity: 3 },
    { id: 'salmon', name: 'Salmón al limón', type: 'dinner', quantity: 0.5 },
    { id: 'lentils', name: 'Lentejas estofadas', type: 'lunch', quantity: 2 },
    { id: 'tortilla', name: 'Tortilla de patatas', type: 'both', quantity: 4 },
    { id: 'chicken', name: 'Pollo al curry', type: 'lunch', quantity: 2 },
];

function exampleMenu() {
    const today = new Date();
    const monday = startOfWeek(today, { weekStartsOn: 1 });
    const menu = {};
    for (let index = 0; index < 7; index++) {
        const day = addDays(monday, index);
        const key = format(day, 'yyyy-MM-dd');
        if (key === format(today, 'yyyy-MM-dd')) {
            menu[`${key}-lunch`] = { meals: [{ mealId: 'pasta', portion: 1 }] };
            menu[`${key}-dinner`] = { meals: [{ mealId: 'salmon', portion: 1 }] };
        } else if (index < 5) {
            menu[`${key}-lunch`] = { meals: [{ mealId: index % 2 ? 'lentils' : 'chicken', portion: 1 }] };
            if (index < 3) menu[`${key}-dinner`] = { mealId: 'tortilla' };
        }
    }
    return menu;
}

export default function PlannerPreview({ Layout }) {
    const { pathname } = useLocation();
    const [menu, setMenu] = useState(exampleMenu);
    const [meals, setMeals] = useState(MEALS);
    const [repository] = useState(exampleFinances);
    const [userData, setUserData] = useState({ houseEnabled: true, financeEnabled: true });
    const [users, setUsers] = useState([
        { id: 'example-user', uid: 'example-user', displayName: 'Alex', email: 'alex@example.test', role: 'admin', householdId: 'example-home' },
        { id: 'example-partner', uid: 'example-partner', displayName: 'Mar', email: 'mar@example.test', role: 'user', householdId: 'example-home' },
    ]);
    const [households] = useState([{ id: 'example-home', name: 'Mi hogar', code: 'DEMO01', createdBy: 'example-user', members: ['example-user', 'example-partner'] }]);
    const [expenseSettings, setExpenseSettings] = useState({
        name: 'Mi hogar', houseStatsCategories: ['groceries', 'home', 'dining'],
    });
    const [houseData, setHouseData] = useState(() => ({
        items: [
            { id: 'table', name: 'Mesa de comedor', category: 'Muebles', status: 'pending', estimated: 42000 },
            { id: 'oven', name: 'Horno', category: 'Electrodomésticos', status: 'purchased', estimated: 32000, actual: 29500 },
            { id: 'lamp', name: 'Lámpara de pie', category: 'Salón', status: 'gift', received: false, payer: 'Mar', estimated: 7500 },
        ],
        payments: [{ id: 'payment', name: 'Entrada vivienda', type: 'oneoff', due: format(addDays(new Date(), 20), 'yyyy-MM-dd'), amount: 300000 }],
        savings: [{ id: 'balance', name: 'Saldo inicial', amount: 860000, date: format(new Date(), 'yyyy-MM-dd') }],
        goals: [{ id: 'goal', name: 'Equipar salón', amount: 145000, date: format(addDays(new Date(), 70), 'yyyy-MM-dd') }],
    }));
    const [expenses, setExpenses] = useState(() => [
        [89.72, 32.5, 58.2], [101, 42, 72], [116, 35, 38], [88, 44, 21], [135, 32, 90],
        [108, 36, 67], [71, 35, 44], [99, 61, 58], [96, 33, 39], [125, 38, 71],
        [91, 52, 50], [84, 36, 29], [114, 39, 61],
    ].flatMap((values, offset) => values.map((amount, index) => ({
        id: `expense-${offset}-${index}`, title: ['Compra semanal', 'Internet', 'Cena'][index], amount,
        date: format(subMonths(new Date(), offset), 'yyyy-MM-dd'), category: ['groceries', 'home', 'dining'][index],
        payerId: index === 1 ? 'example-partner' : 'example-user', chargeTo: 'people', splitAmong: ['example-user', 'example-partner'],
    }))));
    const update = (entries, record) => [...entries.filter(item => item.id !== record.id), record];
    const noWrite = async () => { throw new Error('Esta acción requiere un hogar conectado.'); };
    const data = {
        user: users[0],
        userRole: 'admin',
        household: pathname === '/expenses' ? expenseSettings : households[0],
        householdMembers: users,
        userData,
        meals,
        menu,
        setMenuItem: (date, type, meals) => setMenu(previous => ({ ...previous, [`${date}-${type}`]: { meals } })),
        addMeal: (name, type, quantity) => setMeals(previous => [...previous, { id: crypto.randomUUID(), name, type, quantity }]),
        updateMeal: (id, patch) => setMeals(previous => previous.map(item => item.id === id ? { ...item, ...patch } : item)),
        deleteMeal: id => setMeals(previous => previous.filter(item => item.id !== id)),
        clearStocks: () => setMeals(previous => previous.map(item => ({ ...item, quantity: 0 }))),
        expenses,
        recurringExpenses: [],
        addExpense: (title, amount, category, payerId, splitAmong, splitMode, customAmounts, date, chargeTo) => setExpenses(previous => [
            ...previous, { id: crypto.randomUUID(), title, amount, category, payerId, splitAmong, splitMode, customAmounts, date, chargeTo },
        ]),
        updateExpense: (id, patch) => setExpenses(previous => previous.map(item => item.id === id ? { ...item, ...patch } : item)),
        deleteExpense: id => setExpenses(previous => previous.filter(item => item.id !== id)),
        recordPersonalSettlement: noWrite,
        addRecurringExpense: noWrite, updateRecurringExpense: noWrite, deleteRecurringExpense: noWrite,
        updateHouseStatsCategories: houseStatsCategories => setExpenseSettings(prev => ({ ...prev, houseStatsCategories })),
        updateHouseStatsPeriod: houseStatsPeriod => setExpenseSettings(prev => ({ ...prev, houseStatsPeriod })),
        updateHouseStatsCategoryColor: (id, color) => setExpenseSettings(prev => ({ ...prev, houseStatsCategoryColors: { ...prev.houseStatsCategoryColors, [id]: color } })),
        updateHouseStatsPersons: houseStatsPersons => setExpenseSettings(prev => ({ ...prev, houseStatsPersons })),
        toggleFinanceModule: async enabled => setUserData(value => ({ ...value, financeEnabled: enabled })),
        toggleHouseModule: async enabled => setUserData(value => ({ ...value, houseEnabled: enabled })),
        switchHousehold: noWrite, leaveHousehold: noWrite, removeMember: noWrite, createHousehold: noWrite, joinHousehold: noWrite, logout: noWrite,
        adminUpdateHousehold: noWrite, adminAddUserToHousehold: noWrite, adminCreateHousehold: noWrite, adminSwitchHousehold: noWrite,
        adminCreateGhostUser: noWrite, adminDeleteUser: noWrite, adminDeleteHousehold: noWrite,
    };
    const houseWorkspace = {
        data: houseData,
        change: async (section, records, remove) => setHouseData(previous => ({
            ...previous, [section]: records.reduce((entries, record) => remove ? entries.filter(item => item.id !== record.id) : update(entries, record), previous[section] ?? []),
        })),
        manageCategory: noWrite,
    };
    const pages = {
        '/': <Planner />,
        '/meals': <Meals />,
        '/expenses': <Expenses />,
        '/finances': <Finances repository={repository} />,
        '/house': <HouseWorkspace workspace={houseWorkspace} />,
        '/profile': <Profile fetchHouseholds={async () => households} fetchMembers={async ids => users.filter(item => ids.includes(item.uid))} />,
        '/admin': <Admin preview={{ users, households, setRole: (id, role) => setUsers(previous => previous.map(person => person.id === id ? { ...person, role } : person)) }} />,
    };

    return (
        <StoreContext.Provider value={data}>
            <Layout>
                <PaletteBar>{pages[pathname] ?? pages['/']}</PaletteBar>
            </Layout>
        </StoreContext.Provider>
    );
}
