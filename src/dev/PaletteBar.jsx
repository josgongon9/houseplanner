import React from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { LogOut, Palette } from 'lucide-react';
import { ModeSelector, Theme } from '../context/Theme';
import './palettes.css';

const palettes = [
    ['material', 'Material', 'Iris, rosa y jade', ['#6346bf', '#ec91b7', '#4ab9a8']],
    ['brisa', 'Brisa', 'Azul, mandarina y turquesa', ['#2259c4', '#ff884b', '#00a499']],
    ['aurora', 'Aurora', 'Azul noche, menta y lavanda', ['#17233b', '#5be3cf', '#bca4ff']],
    ['oliva', 'Oliva', 'Crema, oliva y frambuesa', ['#eddbad', '#60722f', '#ae3459']],
    ['original', 'Cacao', 'Marrón y melocotón', ['#201b18', '#78513e', '#ffb38b']],
];

export default function PaletteBar({ children }) {
    const { pathname } = useLocation();
    const [params, setParams] = useSearchParams();
    const current = palettes.find(([id]) => id === params.get('paleta')) ?? palettes[0];
    const defaultMode = ['aurora', 'original'].includes(current[0]) ? 'oscuro' : 'claro';
    const mode = ['claro', 'oscuro'].find(id => id === params.get('modo')) ?? defaultMode;
    const select = (paleta, modo) => setParams({ demo: '1', paleta, modo }, { replace: true });

    return (
        <Theme mode={mode} palette={current[0]} section={pathname} onChange={id => select(current[0], id)}>
            <aside className="palette-bar" aria-label="Demo con datos de ejemplo">
                <strong><Palette size={17} />Demo</strong>
                <div className="palette-list" role="group" aria-label="Paleta de colores">
                    {palettes.map(([id, name, description, colors]) => (
                        <button key={id} type="button" aria-pressed={id === current[0]} title={description}
                            onClick={() => select(id, mode)}>
                            <span aria-hidden="true">{colors.map(color => <i key={color} style={{ background: color }} />)}</span>
                            {name}
                        </button>
                    ))}
                </div>
                <ModeSelector compact />
                <Link to={pathname} aria-label="Salir de la demo"><LogOut size={15} />Salir</Link>
            </aside>
            {children}
        </Theme>
    );
}
