import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { db, collection, updateDoc, doc, onSnapshot } from '../lib/firebase';
import { ShieldAlert, User, ChevronLeft, Home, Edit, Plus, LogIn, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import AppDialog from '../components/AppDialog';

export default function Admin({ preview } = {}) {
    const { user, userRole, adminUpdateHousehold, adminAddUserToHousehold, adminCreateHousehold, adminSwitchHousehold, adminCreateGhostUser, adminDeleteUser, adminDeleteHousehold, household: currentHousehold } = useStore();
    const [users, setUsers] = useState([]);
    const [households, setHouseholds] = useState([]);
    const [activeTab, setActiveTab] = useState('users'); // users, households
    const [loaded, setLoaded] = useState({ users: false, households: false });
    const [loadError, setLoadError] = useState('');
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    const displayedUsers = preview?.users ?? users;
    const displayedHouseholds = preview?.households ?? households;
    const loading = !preview && !(loaded.users && loaded.households);

    // States for Edit/Add
    const [editingHousehold, setEditingHousehold] = useState(null); // ID of household being edited
    const [isCreatingHousehold, setIsCreatingHousehold] = useState(false);
    const [newHouseholdName, setNewHouseholdName] = useState("");

    // States for Adding User to Household
    const [showAddUserModal, setShowAddUserModal] = useState(false); // ID of household
    const [selectedUserToAdd, setSelectedUserToAdd] = useState("");

    useEffect(() => {
        if (preview || !user || userRole !== 'admin') return;
        setLoadError('');
        setLoaded({ users: false, households: false });
        const handleError = () => setLoadError('No se pudieron cargar los datos de administración.');

        // Fetch all users
        const unsubUsers = onSnapshot(collection(db, "users"), (snapshot) => {
            setUsers(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
            setLoaded(previous => ({ ...previous, users: true }));
        }, handleError);

        // Fetch all households
        const unsubHouseholds = onSnapshot(collection(db, "households"), (snapshot) => {
            setHouseholds(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
            setLoaded(previous => ({ ...previous, households: true }));
        }, handleError);

        return () => {
            unsubUsers();
            unsubHouseholds();
        };
    }, [user, userRole, retry, preview]);

    const toggleRole = async (targetUserId, currentRole) => {
        const newRole = currentRole === 'admin' ? 'user' : 'admin';
        if (targetUserId === user.uid) {
            if (!confirm("¿Estás seguro de que quieres quitarte tus propios permisos de administrador?")) return;
        }
        if (preview) { preview.setRole(targetUserId, newRole); return; }
        try {
            setError('');
            await updateDoc(doc(db, "users", targetUserId), { role: newRole });
        } catch { setError('No se pudo cambiar el rol.'); }
    };

    const handleCreateHousehold = async (e) => {
        e.preventDefault();
        if (!newHouseholdName) return;
        await adminCreateHousehold(newHouseholdName);
        setNewHouseholdName("");
        setIsCreatingHousehold(false);
    }

    const handleUpdateHousehold = async (id, name) => {
        await adminUpdateHousehold(id, { name });
        setEditingHousehold(null);
    }

    const closeUserPicker = () => {
        setShowAddUserModal(false);
        setSelectedUserToAdd("");
        setError('');
    };

    const handleAddUserToHousehold = async () => {
        if (!showAddUserModal || !selectedUserToAdd) return;
        try {
            await adminAddUserToHousehold(selectedUserToAdd, showAddUserModal);
            closeUserPicker();
        } catch (e) {
            setError(e.message || 'No se pudo añadir al miembro.');
        }
    }

    if (!user || userRole !== 'admin') {
        return <AccessDenied />;
    }

    const availableUsers = showAddUserModal ? displayedUsers.filter(u => u.householdId !== showAddUserModal) : [];

    return (
        <main className="app-page app-page--narrow">
            <header className="app-page-header">
                <h1 className="app-page-title sr-only md:not-sr-only">Administración</h1>
                <Link to={preview ? '/?demo=1' : '/'} className="app-control" aria-label="Volver al plan" title="Volver al plan"><ChevronLeft size={18} /></Link>
                <div className="app-subnav" role="group" aria-label="Vistas de administración">
                    <button onClick={() => setActiveTab('users')} aria-pressed={activeTab === 'users'}>Usuarios</button>
                    <button onClick={() => setActiveTab('households')} aria-pressed={activeTab === 'households'}>Hogares</button>
                </div>
                {!loading && !loadError && (activeTab === 'users' ? (
                    <button className="app-action" title="Crear usuario de prueba" aria-label="Crear usuario de prueba" onClick={async () => {
                        const name = prompt("Nombre del usuario de prueba:");
                        if (name) await adminCreateGhostUser(name);
                    }}>
                        <Plus size={18} /><span className="hidden sm:inline">Usuario de prueba</span>
                    </button>
                ) : (
                    <button className="app-action" title="Crear nuevo hogar" aria-label="Crear nuevo hogar" onClick={() => setIsCreatingHousehold(true)}>
                        <Plus size={18} /><span className="hidden sm:inline">Crear hogar</span>
                    </button>
                ))}
            </header>

            {error && !showAddUserModal && <p className="app-alert-banner" role="alert">{error}</p>}
            <div className="grid gap-2">
                {loadError ? (
                    <div className="grid gap-2"><p role="alert" className="app-alert-banner">{loadError}</p><button type="button" className="app-control justify-self-start" onClick={() => setRetry(value => value + 1)}>Reintentar</button></div>
                ) : loading ? (
                    <p className="app-empty" role="status">Cargando datos…</p>
                ) : activeTab === 'users' ? (
                    <div className="app-panel divide-y divide-slate-700">
                        {displayedUsers.map(u => (
                            <div key={u.id} className="px-3 py-2 flex gap-2 items-center">
                                <div className="min-w-0 flex-1 flex items-center gap-2">
                                    <Avatar url={u.photoURL} />
                                    <div className="min-w-0 break-words">
                                        <div className="font-bold text-sm">
                                            {u.displayName || "Usuario Anónimo"}
                                            {u.isGhost && <span className="text-[10px] bg-slate-700 px-1 rounded text-slate-300">TEST</span>}
                                        </div>
                                        <div className="text-xs text-slate-400">{u.email}</div>
                                        {u.householdId && <div className="text-xs text-slate-400">{displayedHouseholds.find(h => h.id === u.householdId)?.name}</div>}
                                    </div>
                                </div>

                                <button
                                    onClick={() => toggleRole(u.id, u.role)}
                                    className={`shrink-0 min-h-10 px-2 py-1 rounded-xl text-xs font-bold border transition-colors ${u.role === 'admin'
                                        ? 'bg-primary/20 text-primary border-primary/50 hover:bg-red-500/20 hover:text-red-400 hover:border-red-500/50'
                                        : 'bg-slate-800 text-slate-400 border-slate-600 hover:bg-primary/20 hover:text-primary hover:border-primary/50'
                                        }`}
                                >
                                    {u.role === 'admin' ? 'ADMIN' : 'USUARIO'}
                                </button>
                                {u.id !== user.uid && (
                                    <button
                                        onClick={async () => {
                                            if (confirm(`¿Eliminar permanentemente a "${u.displayName || u.email}"?`)) {
                                                await adminDeleteUser(u.id);
                                            }
                                        }}
                                        aria-label={`Eliminar ${u.displayName || u.email}`} className="min-h-10 px-2 text-slate-400 hover:text-red-400 transition-colors"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                ) : (
                    <>
                        {isCreatingHousehold && (
                            <form onSubmit={handleCreateHousehold} className="app-panel p-2 flex gap-2">
                                <input className="min-w-0 flex-1 bg-black/20 rounded p-2 text-sm" placeholder="Nombre del hogar" value={newHouseholdName} onChange={e => setNewHouseholdName(e.target.value)} autoFocus />
                                <button type="submit" className="text-sm bg-primary text-black font-bold px-3 rounded">Guardar</button>
                                <button type="button" onClick={() => setIsCreatingHousehold(false)} className="text-xs text-red-400 px-2">X</button>
                            </form>
                        )}

                        {displayedHouseholds.map(h => {
                            const isEditing = editingHousehold === h.id;
                            const isCurrent = currentHousehold?.id === h.id;

                            return (
                                <div key={h.id} className={`p-3 rounded-xl border relative overflow-hidden ${isCurrent ? 'bg-emerald-500/10 border-emerald-500' : 'bg-surface border-slate-700'}`}>
                                    <div className="flex justify-between items-start mb-2 relative z-10">
                                        <div className="flex items-center gap-2 w-full min-w-0">
                                            <div className={`p-2 rounded-lg ${isCurrent ? 'bg-emerald-500/20' : 'bg-slate-800'}`}>
                                                <Home size={20} className={isCurrent ? 'text-emerald-400' : 'text-primary'} />
                                            </div>

                                            {isEditing ? (
                                                <div className="min-w-0 flex-1 flex gap-2">
                                                    <input className="min-w-0 flex-1 bg-black/50 text-white rounded px-2" defaultValue={h.name} id={`edit-name-${h.id}`} />
                                                    <button onClick={() => handleUpdateHousehold(h.id, document.getElementById(`edit-name-${h.id}`).value)} className="text-green-400 text-xs font-bold">OK</button>
                                                    <button onClick={() => setEditingHousehold(null)} className="text-red-400 text-xs">X</button>
                                                </div>
                                            ) : (
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap gap-2 justify-between items-center">
                                                        <h3
                                                            className={`font-bold text-base break-all cursor-pointer hover:text-primary transition-colors ${isCurrent ? 'text-emerald-400' : ''}`}
                                                            onClick={() => setEditingHousehold(h.id)}
                                                        >
                                                            {h.name}
                                                        </h3>
                                                        <div className="flex gap-1 min-h-9">
                                                            {!isCurrent && (
                                                                <button
                                                                    onClick={async () => {
                                                                        if (confirm(`¿Entrar al hogar "${h.name}" como Administrador?`)) {
                                                                            await adminSwitchHousehold(h.id);
                                                                        }
                                                                    }}
                                                                    className="p-1.5 bg-slate-700 hover:bg-emerald-600 text-emerald-400 hover:text-white rounded transition-colors flex items-center gap-1"
                                                                    title="Entrar a este hogar"
                                                                >
                                                                    <LogIn size={14} /> <span className="text-[10px] font-bold">ENTRAR</span>
                                                                </button>
                                                            )}
                                                            <button aria-label={`Editar ${h.name}`} onClick={() => setEditingHousehold(h.id)} className="p-2.5 bg-slate-700 hover:bg-white text-slate-400 hover:text-black rounded transition-colors"><Edit size={14} /></button>
                                                            <button
                                                                aria-label={`Eliminar ${h.name}`}
                                                                onClick={async () => {
                                                                    if (confirm(`¿Eliminar EL HOGAR "${h.name}" y todos sus datos? (No se puede deshacer)`)) {
                                                                        await adminDeleteHousehold(h.id);
                                                                    }
                                                                }}
                                                                className="p-2.5 bg-slate-700 hover:bg-red-600 text-slate-400 hover:text-white rounded transition-colors"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                    <div className="text-xs text-slate-400 font-mono bg-black/30 px-2 py-0.5 rounded inline-block mt-1 border border-slate-700">
                                                        CÓDIGO: <span className="text-white font-bold tracking-widest">{h.code}</span>
                                                    </div>
                                                    {isCurrent && <span className="ml-2 text-xs font-bold text-emerald-400">Actual</span>}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Members */}
                                    <div className="mt-2 pt-2 border-t border-slate-700 space-y-1">
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-slate-500">MIEMBROS ({h.members?.length || 0})</span>
                                            <button onClick={() => { setError(''); setShowAddUserModal(h.id); }} className="text-[10px] bg-slate-800 px-2 py-1 rounded hover:bg-slate-700 text-primary">+ AÑADIR</button>
                                        </div>
                                        <div className="flex flex-wrap gap-1">
                                            {h.members?.map(mid => {
                                                const mem = displayedUsers.find(u => u.id === mid);
                                                return (
                                                    <span key={mid} className="text-xs px-2 py-1 bg-slate-800 rounded-full flex items-center gap-1 border border-slate-700">
                                                        <Avatar url={mem?.photoURL} size="xs" /> {mem?.displayName || '...'}
                                                    </span>
                                                )
                                            })}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </>
                )}
            </div>

            {/* ADD USER MODAL */}
            {
                showAddUserModal && (
                    <AppDialog title="Añadir usuario a hogar" className="sm:max-w-sm" onClose={closeUserPicker}
                        footer={<>
                            {error && <p className="app-alert-banner" role="alert">{error}</p>}
                            <div className="flex gap-2">
                                <button onClick={handleAddUserToHousehold} disabled={!selectedUserToAdd} className="app-action flex-1">Añadir</button>
                                <button onClick={closeUserPicker} className="app-control flex-1">Cancelar</button>
                            </div>
                        </>}
                    >
                        <div className="space-y-2">
                            {!availableUsers.length && <p className="app-empty">No hay usuarios disponibles.</p>}
                            {availableUsers.map(u => (
                                <button
                                    key={u.id}
                                    onClick={() => setSelectedUserToAdd(u.id)}
                                    aria-pressed={selectedUserToAdd === u.id}
                                    className={`w-full text-left p-2 rounded flex items-center gap-3 hover:bg-slate-800 border ${selectedUserToAdd === u.id ? 'border-primary bg-primary/10' : 'border-transparent'}`}
                                >
                                    <Avatar url={u.photoURL} size="xs" />
                                    <div className="overflow-hidden">
                                        <div className="font-bold text-sm truncate">{u.displayName}</div>
                                        <div className="text-[10px] text-slate-400 truncate">{u.email}</div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </AppDialog>
                )
            }

        </main>
    );
}

const AccessDenied = () => (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
        <ShieldAlert size={64} className="text-red-500" />
        <h1 className="text-2xl font-bold">Acceso Denegado</h1>
        <Link to="/" className="text-primary hover:underline">Volver al inicio</Link>
    </div>
);

const Avatar = ({ url, size = 'md' }) => {
    const s = size === 'xs' ? 'w-6 h-6' : 'w-10 h-10';
    if (!url) return <div className={`${s} bg-slate-700 rounded-full flex items-center justify-center`}><User size={size === 'xs' ? 14 : 20} /></div>
    return <img src={url} className={`${s} rounded-full border border-slate-600`} />
}
