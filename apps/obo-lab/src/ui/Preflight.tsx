// Shown when Run finds wiring problems: what is wrong, in plain words, with "Show me" to pick the
// part out on the board, and the choice to fix it first or run anyway.

import {useEffect} from 'react';

import {PARTS} from '../circuit/parts';
import {run} from '../sim/engine';
import {useStore} from '../store';
import {Icon, PART_ICONS} from './icons';

export function Preflight() {
  const pre = useStore((s) => s.preflight);
  const parts = useStore((s) => s.parts);
  const close = () => useStore.setState({preflight: null});
  useEffect(() => {
    if (!pre) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [pre]);
  if (!pre) return null;
  const danger = pre.problems.some((p) => p.level === 'danger');
  const show = (partId?: string) => {
    close();
    if (partId) useStore.setState({selection: {kind: 'part', id: partId}, diagram: false});
  };
  return (
    <div className="preflight-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="preflight" role="alertdialog" aria-labelledby="preflight-title" aria-describedby="preflight-list">
        <div className="preflight-head">
          <span className={`preflight-badge ${danger ? 'danger' : ''}`}>{danger ? '⚡' : '🔍'}</span>
          <div>
            <h2 id="preflight-title">{danger ? 'Stop! Check your wiring first' : 'Let’s check your circuit first'}</h2>
            <p>
              Obo found {pre.problems.length === 1 ? 'one thing' : `${pre.problems.length} things`} that could stop it working
              {danger ? ', and one could damage a real board' : ''}:
            </p>
          </div>
        </div>
        <ul id="preflight-list" className="preflight-list">
          {pre.problems.map((p) => {
            const part = p.partId ? parts.find((q) => q.id === p.partId) : undefined;
            return (
              <li key={p.key} className={p.level}>
                <span className="preflight-icon">{part ? PART_ICONS[part.type] : Icon.wire}</span>
                <span className="preflight-text">
                  {part && <b>{PARTS[part.type].name}</b>}
                  {p.text}
                </span>
                {part && (
                  <button className="chip" onClick={() => show(part.id)}>
                    Show me
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <div className="preflight-actions">
          <button className="ghost-btn" onClick={() => run(pre.stepping, true)}>
            Run anyway
          </button>
          <button className="primary-btn" onClick={() => show(pre.problems.find((p) => p.partId)?.partId)} autoFocus>
            I’ll fix it
          </button>
        </div>
      </div>
    </div>
  );
}
