import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Home, ArrowRight, KeyRound, Plus } from 'lucide-react';

export default function HouseholdSetup() {
    const { createHousehold, joinHousehold, logout } = useStore();
    const [mode, setMode] = useState('welcome'); // welcome, create, join
    const [name, setName] = useState("");
    const [code, setCode] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const creating = mode === 'create';

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        try {
            if (creating) await createHousehold(name);
            else await joinHousehold(code);
        } catch (e) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="app-setup">
            <section className="app-panel" aria-labelledby="setup-title">
                <span className="app-brand-mark"><Home size={21} aria-hidden="true" /></span>
                <h1 id="setup-title" className="app-page-title">{mode === 'welcome' ? 'Tu hogar' : creating ? 'Crear hogar' : 'Unirse a un hogar'}</h1>
                {mode === 'welcome' ? (
                    <>
                        <button type="button" onClick={() => setMode('create')} className="app-action"><Plus size={18} /> Crear hogar</button>
                        <button type="button" onClick={() => setMode('join')} className="app-control"><KeyRound size={18} /> Introducir código</button>
                        <button type="button" onClick={logout} className="min-h-11 text-sm text-slate-400 hover:text-white">Cerrar sesión</button>
                    </>
                ) : (
                    <>
                        <form onSubmit={handleSubmit} className="grid gap-3">
                            <label className="grid gap-1.5 text-sm text-slate-400">
                                {creating ? 'Nombre del hogar' : 'Código de invitación'}
                                <input
                                    key={mode}
                                    value={creating ? name : code}
                                    onChange={e => creating ? setName(e.target.value) : setCode(e.target.value)}
                                    className={`w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-base text-slate-100 ${creating ? '' : 'uppercase tracking-widest'}`}
                                    placeholder={creating ? 'Ej. Casa de José' : 'XXXXXX'}
                                    maxLength={creating ? undefined : 6}
                                    autoCapitalize={creating ? 'sentences' : 'characters'}
                                    disabled={loading}
                                    required
                                />
                            </label>
                            {error && <p role="alert" className="app-alert-banner">{error}</p>}
                            <button type="submit" disabled={loading} className="app-action">
                                {loading ? 'Guardando…' : creating ? 'Crear hogar' : 'Unirse'} <ArrowRight size={18} />
                            </button>
                        </form>
                        <button type="button" disabled={loading} onClick={() => { setError(''); setMode('welcome'); }} className="app-control">Volver</button>
                    </>
                )}
            </section>
        </main>
    );
}
