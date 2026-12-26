import {
  buildMonthCalendarGrid,
  formatDateHeader,
  formatModeLabel,
  formatMonthYearLabel,
  getLocalDateKey,
  groupHistoryByDate,
  summarizeHistory,
} from '@engine';
import React, { useMemo, useState } from 'react';
import { useWebStore } from '../store/useWebStore';

interface HistoryModalProps {
  onClose: () => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({ onClose }) => {
  const matchHistory = useWebStore((s) => s.matchHistory);
  const [showCal, setShowCal] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());

  const datesWithGames = useMemo(
    () => new Set(matchHistory.map((m) => m.dateKey)),
    [matchHistory]
  );

  const filtered = useMemo(
    () =>
      selectedDate
        ? matchHistory.filter((m) => m.dateKey === selectedDate)
        : matchHistory,
    [matchHistory, selectedDate]
  );

  const groups = useMemo(() => groupHistoryByDate(filtered), [filtered]);
  const summary = useMemo(() => summarizeHistory(filtered), [filtered]);
  const calCells = useMemo(
    () => buildMonthCalendarGrid(calYear, calMonth),
    [calYear, calMonth]
  );
  const todayKey = getLocalDateKey();

  const stepMonth = (delta: number) => {
    const dt = new Date(calYear, calMonth + delta, 1);
    setCalYear(dt.getFullYear());
    setCalMonth(dt.getMonth());
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Match History">
      <div className="modal-card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 className="card-title" style={{ margin: 0 }}>
            📅 Match History
          </h2>
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowCal((v) => !v)}
            >
              {showCal ? 'Hide Calendar' : '🗓️ Calendar'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="row-wrap" style={{ marginBottom: 12 }}>
          <span className="pill">{summary.total} Games</span>
          <span className="pill pill-surge">{summary.wins}W</span>
          <span className="pill pill-danger">{summary.losses}L</span>
          <span className="pill">{summary.draws}D</span>
          {selectedDate && (
            <button
              type="button"
              className="pill pill-amber"
              onClick={() => setSelectedDate(null)}
            >
              Filter: {selectedDate} ✕
            </button>
          )}
        </div>

        {showCal && (
          <div
            style={{
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              padding: 12,
              marginBottom: 14,
            }}
          >
            <div className="row-between">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => stepMonth(-1)}>
                ←
              </button>
              <strong>{formatMonthYearLabel(calYear, calMonth)}</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => stepMonth(1)}>
                →
              </button>
            </div>
            <div className="calendar-grid">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                <div key={d} className="cal-head">
                  {d}
                </div>
              ))}
              {calCells.map((cell, idx) =>
                cell.day === null ? (
                  <div key={idx} />
                ) : (
                  <button
                    key={cell.dateKey}
                    type="button"
                    className={`cal-cell ${datesWithGames.has(cell.dateKey!) ? 'has-games' : ''} ${selectedDate === cell.dateKey ? 'selected' : ''}`}
                    onClick={() =>
                      setSelectedDate((prev) => (prev === cell.dateKey ? null : cell.dateKey))
                    }
                  >
                    {cell.day}
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {groups.length === 0 ? (
          <p className="card-sub" style={{ textAlign: 'center', padding: '24px 0' }}>
            No completed matches yet. Jump into a duel and your history will appear here!
          </p>
        ) : (
          <div className="list-stack">
            {groups.map((group) => (
              <div key={group.dateKey}>
                <div className="section-kicker" style={{ margin: '8px 0 6px' }}>
                  {formatDateHeader(group.dateKey, todayKey)}
                </div>
                <div className="list-stack">
                  {group.items.map((item) => (
                    <div key={item.id} className="list-row">
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 14 }}>
                          {item.outcome === 'win' ? '🏆 Won' : item.outcome === 'loss' ? '⚔️ Lost' : '🤝 Draw'}{' '}
                          vs. {item.opponentName}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {formatModeLabel(item.mode, Boolean(item.isShadow))} · {item.myTiles}–
                          {item.oppTiles} squares · {item.roundsPlayed} rounds
                        </div>
                      </div>
                      <span className="pill pill-p1">{item.myEnergyLeft}⚡ left</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
