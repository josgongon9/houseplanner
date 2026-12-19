import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { ModeSelector } from '../context/Theme';
import { db, collection, query, where, getDocs, documentId } from '../lib/firebase';
import { User, Home, LogOut, Plus, Loader2, UserMinus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

async function loadHouseholds(userId) {
    const snapshot = await getDocs(query(collection(db, 'households'), where('members', 'array-contains', userId)));
    return snapshot.docs.map(record => ({ ...record.data(), id: record.id }));
}

async function loadMembers(ids) {
    const members = [];
    for (let index = 0; index < ids.length; index += 10) {
        const snapshot = await getDocs(query(collection(db, 'users'), where(documentId(), 'in', ids.slice(index, index + 10))));
        members.push(...snapshot.docs.map(record => ({ ...record.data(), uid: record.id })));
    }
    return members;
}

export default function Profile({ fetchHouseholds = loadHouseholds, fetchMembers = loadMembers } = {}) {
    const { user, userData, household, switchHousehold, removeMember, logout, createHousehold, joinHousehold, toggleFinanceModule, toggleHouseModule } = useStore();
    const [savingHouse, setSavingHouse] = useState(false);
    const [houseError, setHouseError] = useState('');
    const [savingFinance, setSavingFinance] = useState(false);
    const [financeError, setFinanceError] = useState('');
    const [homesError, setHomesError] = useState('');
    const [membersError, setMembersError] = useState('');
    const [homeReload, setHomeReload] = useState(0);
    const [myHouseholds, setMyHouseholds] = useState([]);
    const [loadingHomes, setLoadingHomes] = useState(true);
    const [expandedHome, setExpandedHome] = useState(null);
    const [homeMembers, setHomeMembers] = useState({});
    const [loadingMembers, setLoadingMembers] = useState(false);
    const [homeActionError, setHomeActionError] = useState('');
    const [homeBusy, setHomeBusy] = useState(false);

    const [isCreating, setIsCreating] = useState(false);
    const [isJoining, setIsJoining] = useState(false);
    const [newHomeName, setNewHomeName] = useState("");
    const [joinCode, setJoinCode] = useState("");
    const navigate = useNavigate();

    const userId = user?.uid;
    useEffect(() => {
        if (!userId) return;
        let active = true;
        setLoadingHomes(true);
        setHomesError('');
        fetchHouseholds(userId)
            .then(homes => { if (active) setMyHouseholds(homes); })
            .catch(() => { if (active) setHomesError('No se pudieron cargar tus hogares.'); })
            .finally(() => { if (active) setLoadingHomes(false); });
        return () => { active = false; };
    }, [userId, fetchHouseholds, homeReload]);

    const fetchHomeMembers = async (home) => {
        if (expandedHome?.id === home.id) {
            setExpandedHome(null);
            return;
        }

        setExpandedHome(home);
        setMembersError('');
        if (homeMembers[home.id]) return; // Already fetched

        setLoadingMembers(true);
        try {
            const users = await fetchMembers(home.members || []);
            setHomeMembers(prev => ({ ...prev, [home.id]: users }));
        } catch {
            setMembersError('No se pudieron cargar los miembros.');
        } finally {
            setLoadingMembers(false);
        }
    };

    const handleRemoveMember = async (homeId, member) => {
        const isSelf = member.uid === user.uid;
        const msg = isSelf
            ? `¿Estás seguro de que quieres salir del hogar?`
            : `¿Eliminar a ${member.displayName} de este hogar?`;

        if (confirm(msg)) {
            try { await removeMember(homeId, member.uid); }
            catch { setMembersError('No se pudo actualizar la lista de miembros.'); return; }

            if (isSelf) {
                setExpandedHome(null);
                setMyHouseholds(prev => prev.filter(h => h.id !== homeId));
            } else {
                setHomeMembers(prev => ({
                    ...prev,
                    [homeId]: prev[homeId].filter(m => m.uid !== member.uid)
                }));
                // Also update the member count in myHouseholds if needed
                setMyHouseholds(prev => prev.map(h =>
                    h.id === homeId
                        ? { ...h, members: h.members.filter(id => id !== member.uid) }
                        : h
                ));
            }
        }
    };

    const handleSwitch = async (id) => {
        if (id === household?.id) return;
        setHomeActionError('');
        try { await switchHousehold(id); }
        catch { setHomeActionError('No se pudo cambiar de hogar.'); }
    };

    const handleLogout = async () => {
        if (confirm("¿Cerrar sesión?")) {
            try { await logout(); navigate('/'); }
            catch { setHomeActionError('No se pudo cerrar la sesión.'); }
        }
    }

    const handleCreate = async (e) => {
        e.preventDefault();
        if (!newHomeName.trim() || homeBusy) return;
        setHomeBusy(true);
        setHomeActionError('');
        try {
            await createHousehold(newHomeName.trim());
            setNewHomeName("");
            setIsCreating(false);
            setHomeReload(value => value + 1);
        } catch { setHomeActionError('No se pudo crear el hogar.'); }
        finally { setHomeBusy(false); }
    }

    const handleJoin = async (e) => {
        e.preventDefault();
        if (!joinCode.trim() || homeBusy) return;
        setHomeBusy(true);
        setHomeActionError('');
        try {
            await joinHousehold(joinCode.trim());
            setJoinCode("");
            setIsJoining(false);
            setHomeReload(value => value + 1);
        } catch (e) { setHomeActionError(e.message || 'No se pudo unir al hogar.'); }
        finally { setHomeBusy(false); }
    }

    return (
        <main className="app-page app-page--narrow">
            <h1 className="sr-only">Perfil</h1>

            {/* User Info */}
            <div className="app-panel flex items-center gap-3 p-3">
                {user?.photoURL ? (
                    <img src={user.photoURL} alt="" className="w-11 h-11 shrink-0 rounded-full border-2 border-primary/60" />
                ) : (
                    <div className="w-11 h-11 shrink-0 rounded-full bg-primary/10 flex items-center justify-center border border-primary/30">
                        <User size={23} className="text-slate-400" />
                    </div>
                )}
                <div className="min-w-0 break-words">
                    <h2 className="font-bold text-base text-white">{user?.displayName}</h2>
                    <p className="text-sm text-slate-400">{user?.email}</p>
                </div>
            </div>

            <section className="app-panel profile-appearance" aria-labelledby="profile-appearance">
                <h2 id="profile-appearance" className="font-bold text-sm text-slate-400">Apariencia</h2>
                <ModeSelector />
            </section>

            {/* Feature Toggles */}
            <section className="app-panel grid gap-x-3 px-3 py-2 sm:grid-cols-[auto_1fr_1fr] sm:items-center" aria-labelledby="profile-modules">
                <h2 id="profile-modules" className="font-bold text-sm text-slate-400">Módulos</h2>
                <label className="app-switch text-sm">
                    <span>Finanzas personales</span>
                    <span className="relative">
                        <input
                            type="checkbox"
                            className="sr-only peer"
                            checked={userData?.financeEnabled || false}
                            disabled={savingFinance}
                            onChange={async (e) => {
                                setSavingFinance(true);
                                setFinanceError('');
                                try { await toggleFinanceModule(e.target.checked); }
                                catch { setFinanceError('No se ha podido cambiar la configuración de Finanzas.'); }
                                finally { setSavingFinance(false); }
                            }}
                        />
                        <span className="app-switch-track" aria-hidden="true" />
                    </span>
                </label>
                <label className="app-switch text-sm">
                    <span>Casa</span>
                    <span className="relative">
                        <input type="checkbox" aria-label="Activar Casa" className="sr-only peer" checked={userData?.houseEnabled || false} disabled={savingHouse} onChange={async e => {
                            const enabled = e.target.checked;
                            setSavingHouse(true); setHouseError('');
                            try { await toggleHouseModule(enabled); } catch { setHouseError('No se ha podido cambiar la configuración de Casa.'); }
                            finally { setSavingHouse(false); }
                        }} />
                        <span className="app-switch-track" aria-hidden="true" />
                    </span>
                </label>
                {financeError && <p role="alert" className="app-alert-banner col-span-full">{financeError}</p>}
                {houseError && <p role="alert" className="app-alert-banner col-span-full">{houseError}</p>}
            </section>

            {/* Households List */}
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <h2 className="font-bold text-base flex items-center gap-2">
                        <Home size={20} className="text-primary" /> Mis hogares
                    </h2>
                </div>

                {homesError ? (
                    <div className="grid gap-2"><p role="alert" className="app-alert-banner">{homesError}</p>
                        <button type="button" className="app-control justify-self-start" onClick={() => setHomeReload(value => value + 1)}>Reintentar</button></div>
                ) : loadingHomes ? (
                    <div className="app-empty" role="status">Cargando hogares…</div>
                ) : (
                    <div className="space-y-2">
                        {myHouseholds.map(home => (
                            <div key={home.id} className="space-y-2">
                                <div
                                    className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between transition-all ${household?.id === home.id
                                        ? 'bg-primary/5 border-primary/40'
                                        : 'bg-surface border-slate-700 hover:border-slate-500'
                                        }`}
                                >
                                    <button
                                        type="button"
                                        className="text-left min-h-11 flex-1 min-w-0 break-words"
                                        onClick={() => handleSwitch(home.id)}
                                    >
                                        <span className="flex flex-wrap items-center gap-2">
                                            <span className={`font-bold break-words ${household?.id === home.id ? 'text-primary' : 'text-slate-200'}`}>
                                                {home.name}
                                            </span>
                                            {household?.id === home.id && (
                                                <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-lg font-bold">Activo</span>
                                            )}
                                        </span>
                                        <span className="block text-xs text-slate-400 font-mono">Código: {home.code}</span>
                                    </button>
                                    <div className="flex items-center gap-1">
                                        <button
                                            onClick={() => fetchHomeMembers(home)}
                                            className="app-control"
                                            aria-expanded={expandedHome?.id === home.id}
                                            aria-label={`Ver miembros de ${home.name}`}
                                            title="Ver miembros"
                                        >
                                            <Plus size={18} className={`transition-transform duration-300 ${expandedHome?.id === home.id ? 'rotate-45' : ''}`} />
                                        </button>
                                    </div>
                                </div>

                                {/* Members List Table */}
                                {expandedHome?.id === home.id && (
                                    <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-3 animate-in slide-in-from-top-2">
                                        <h5 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3 px-1">Miembros del Hogar</h5>
                                        {membersError ? <p role="alert" className="app-alert-banner">{membersError}</p> : loadingMembers && !homeMembers[home.id] ? (
                                            <div className="flex justify-center p-2" role="status"><Loader2 className="w-4 h-4 animate-spin text-primary" /><span className="sr-only">Cargando miembros…</span></div>
                                        ) : (
                                            <div className="space-y-2">
                                                {(homeMembers[home.id] || []).map(member => (
                                                    <div key={member.uid} className="flex items-center justify-between bg-surface p-2 rounded-lg border border-slate-800/50">
                                                        <div className="flex items-center gap-2">
                                                            {member.photoURL ? (
                                                                <img src={member.photoURL} alt="" className="w-6 h-6 rounded-full" />
                                                            ) : (
                                                                <div className="w-6 h-6 rounded-full bg-slate-700 flex items-center justify-center text-[10px] text-slate-400">
                                                                    {member.displayName?.charAt(0)}
                                                                </div>
                                                            )}
                                                            <span className={`text-sm ${member.uid === user.uid ? 'text-emerald-400 font-bold' : 'text-slate-300'}`}>
                                                                {member.displayName} {member.uid === user.uid && '(Tú)'}
                                                            </span>
                                                        </div>
                                                        <button
                                                            onClick={() => handleRemoveMember(home.id, member)}
                                                            className="app-control !text-red-300"
                                                            title={member.uid === user.uid ? "Salir del hogar" : "Eliminar del hogar"}
                                                        >
                                                            <UserMinus size={14} />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {/* Actions: Join or Create */}
                {homeActionError && <p role="alert" className="app-alert-banner">{homeActionError}</p>}
                <div className="grid grid-cols-2 gap-2">
                    <button
                        onClick={() => { setIsCreating(!isCreating); setIsJoining(false); setHomeActionError(''); }}
                        className="app-control"
                        disabled={homeBusy}
                        aria-expanded={isCreating}
                    >
                        Crear hogar
                    </button>
                    <button
                        onClick={() => { setIsJoining(!isJoining); setIsCreating(false); setHomeActionError(''); }}
                        className="app-control"
                        disabled={homeBusy}
                        aria-expanded={isJoining}
                    >
                        Unirse a un hogar
                    </button>
                </div>

                {/* Create Form */}
                {isCreating && (
                    <form onSubmit={handleCreate} className="bg-slate-800 p-4 rounded-xl border border-slate-700 animate-in slide-in-from-top-2">
                        <label htmlFor="profile-home-name" className="block text-sm text-slate-400 mb-1">Nombre del hogar</label>
                        <div className="flex gap-2">
                            <input
                                id="profile-home-name" value={newHomeName}
                                onChange={e => setNewHomeName(e.target.value)}
                                className="app-input"
                                placeholder="Ej. Casa de la Playa"
                                autoFocus
                            />
                            <button type="submit" className="app-action" disabled={homeBusy}>{homeBusy ? 'Guardando…' : 'Crear'}</button>
                        </div>
                    </form>
                )}

                {/* Join Form */}
                {isJoining && (
                    <form onSubmit={handleJoin} className="bg-slate-800 p-4 rounded-xl border border-slate-700 animate-in slide-in-from-top-2">
                        <label htmlFor="profile-home-code" className="block text-sm text-slate-400 mb-1">Código de invitación</label>
                        <div className="flex gap-2">
                            <input
                                id="profile-home-code" value={joinCode}
                                onChange={e => setJoinCode(e.target.value)}
                                className="app-input uppercase font-mono"
                                placeholder="XXXXXX"
                                autoFocus
                                maxLength={6}
                            />
                            <button type="submit" className="app-action" disabled={homeBusy}>{homeBusy ? 'Guardando…' : 'Unirse'}</button>
                        </div>
                    </form>
                )}
            </div>

            <div className="pt-2 border-t border-slate-800">
                <button
                    onClick={handleLogout}
                    className="w-full flex items-center justify-center gap-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 min-h-11 rounded-xl transition-colors text-sm font-bold"
                >
                    <LogOut size={20} />
                    Cerrar Sesión
                </button>
            </div>

        </main>
    );
}
