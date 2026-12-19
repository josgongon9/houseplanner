import React from 'react';
import { ArrowRight, Home } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export default function Login() {
    const { login } = useStore();

    return (
        <main className="login">
            <div className="login-card">
                <div className="login-photo" aria-hidden="true" />
                <div className="login-content">
                    <span className="app-brand-mark"><Home size={21} /></span>
                    <h1>House Planner</h1>
                    <button type="button" className="app-action" onClick={login}>
                        Continuar con Google <ArrowRight size={17} />
                    </button>
                </div>
            </div>
        </main>
    );
}
