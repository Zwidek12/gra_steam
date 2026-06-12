import { DeliveryRecord } from '../engine/types.js';

const MAX_VISIBLE = 22;

interface LogEntry {
  tick:      number;
  droneName: string;
  msg:       string;
  cls:       string;   // CSS class: log-a | log-b | log-delivery | log-stranded
}

/** Rolling event log panel. */
export class EventLog {
  private _entries: LogEntry[] = [];
  private _el:      HTMLElement;

  constructor(containerId: string) {
    const el = document.getElementById(containerId);
    if (!el) throw new Error(`#${containerId} not found`);
    this._el = el;
  }

  addScriptLog(tick: number, droneName: string, msg: string, droneIdx: number): void {
    const cls = droneIdx === 0 ? 'log-a' : 'log-b';
    const isStranded = msg.includes('STRANDED') || msg.includes('OUT OF FUEL');
    this._push({ tick, droneName, msg, cls: isStranded ? 'log-stranded' : cls });
  }

  addDelivery(tick: number, record: DeliveryRecord, droneIdx: number): void {
    const cls  = droneIdx === 0 ? 'log-a' : 'log-b';
    const msg  = `★ DELIVERY  ${record.cargoUnits} units  +${record.creditsEarned.toLocaleString()} cr`;
    this._push({ tick, droneName: record.droneName, msg, cls: `log-delivery ${cls}` });
  }

  // ── Private ───────────────────────────────────────────────────────────────

  private _push(entry: LogEntry): void {
    this._entries.push(entry);
    this._render();
  }

  private _render(): void {
    const visible = this._entries.slice(-MAX_VISIBLE);
    this._el.innerHTML = visible.map(e => `
      <div class="log-line">
        <span class="log-tick">[${String(e.tick).padStart(5, ' ')}]</span>
        <span class="log-name ${e.cls.split(' ')[0]}">${e.droneName.padEnd(9)}</span>
        <span class="log-msg ${e.cls}">${this._escape(e.msg)}</span>
      </div>
    `).join('');
    this._el.scrollTop = this._el.scrollHeight;
  }

  private _escape(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
