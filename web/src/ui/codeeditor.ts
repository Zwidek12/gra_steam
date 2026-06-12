/**
 * Code editor with per-drone tabs + FLEET CTRL tab.
 * Ctrl+Enter applies, Tab inserts 4 spaces.
 */
import { UserScriptInterpreter, FleetController } from '../engine/usscript.js';
import { DRONE_COLORS } from '../engine/types.js';

export class CodeEditor {
  private readonly _container: HTMLElement;
  private _interpreters: UserScriptInterpreter[];
  private _fleet:        FleetController;
  private _selected:     number  = 0;   // index into tabs; last tab = fleet
  private _tabEls:       HTMLElement[] = [];
  private _textarea:     HTMLTextAreaElement;
  private _errEl:        HTMLElement;
  private _applyBtn:     HTMLButtonElement;

  constructor(
    containerId:  string,
    interpreters: UserScriptInterpreter[],
    fleet:        FleetController,
  ) {
    const el = document.getElementById(containerId);
    if (!el) throw new Error(`#${containerId} not found`);
    this._container    = el;
    this._interpreters = interpreters;
    this._fleet        = fleet;
    this._textarea     = null!;
    this._errEl        = null!;
    this._applyBtn     = null!;
    this._build();
  }

  addDroneTab(interp: UserScriptInterpreter): void {
    // NOTE: interp is already in this._interpreters (shared array reference from main.ts).
    // We only need to add the DOM tab — no push here.
    const idx  = this._interpreters.indexOf(interp);
    if (idx === -1) return;
    const tab  = this._makeTab(idx, false);
    this._tabEls.splice(idx, 0, tab);
    const tabs     = this._container.querySelector('.ce-tabs');
    const lastTab  = tabs?.lastElementChild;   // fleet tab
    if (tabs && lastTab) tabs.insertBefore(tab, lastTab);
    else tabs?.appendChild(tab);
  }

  // ── Private ────────────────────────────────────────────────────────────────

  private _build(): void {
    this._container.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'ce-wrap';

    const tabs = document.createElement('div');
    tabs.className = 'ce-tabs';

    this._tabEls = this._interpreters.map((_, i) => {
      const t = this._makeTab(i, false);
      tabs.appendChild(t);
      return t;
    });

    const fleetTab = this._makeTab(this._interpreters.length, true);
    this._tabEls.push(fleetTab);
    tabs.appendChild(fleetTab);

    const toolbar = document.createElement('div');
    toolbar.className = 'ce-toolbar';

    this._applyBtn = document.createElement('button');
    this._applyBtn.className = 'ce-btn ce-apply';
    this._applyBtn.textContent = '▶ APPLY';

    const resetBtn = document.createElement('button');
    resetBtn.className = 'ce-btn ce-reset';
    resetBtn.textContent = '⟳ DEFAULT';

    this._errEl = document.createElement('span');
    this._errEl.className = 'ce-error';

    toolbar.appendChild(this._applyBtn);
    toolbar.appendChild(resetBtn);
    toolbar.appendChild(this._errEl);

    this._textarea = document.createElement('textarea');
    this._textarea.className  = 'ce-textarea';
    this._textarea.spellcheck = false;
    this._textarea.autocomplete = 'off';

    wrap.appendChild(tabs);
    wrap.appendChild(toolbar);
    wrap.appendChild(this._textarea);
    this._container.appendChild(wrap);

    this._applyBtn.addEventListener('click', () => this._apply());
    resetBtn.addEventListener('click',       () => this._reset());
    this._textarea.addEventListener('keydown', e => {
      if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); this._apply(); }
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = this._textarea.selectionStart;
        const v = this._textarea.value;
        this._textarea.value = v.slice(0, s) + '    ' + v.slice(this._textarea.selectionEnd);
        this._textarea.selectionStart = this._textarea.selectionEnd = s + 4;
      }
    });

    this._selectTab(0);
  }

  private _makeTab(idx: number, isFleet: boolean): HTMLElement {
    const tab = document.createElement('div');
    tab.className = 'ce-tab';
    tab.dataset['idx']   = String(idx);
    tab.dataset['fleet'] = String(isFleet);

    if (isFleet) {
      tab.innerHTML = `<span style="color:#ffd740">◆</span> FLEET CTRL`;
      tab.style.setProperty('--tab-color', '#ffd740');
    } else {
      const color  = DRONE_COLORS[idx % DRONE_COLORS.length] as string;
      const letter = 'ABCD'[idx];
      tab.innerHTML = `<span style="color:${color}">◆</span> Drone-${letter}`;
      tab.style.setProperty('--tab-color', color);
    }
    tab.addEventListener('click', () => this._selectTab(idx));
    return tab;
  }

  private _fleetTabIdx(): number { return this._interpreters.length; }

  private _selectTab(idx: number): void {
    this._selected = idx;
    this._tabEls.forEach((t, i) => t.classList.toggle('active', i === idx));

    if (idx === this._fleetTabIdx()) {
      this._textarea.value = this._fleet.source;
      this._showError(this._fleet.compileError);
    } else {
      const interp = this._interpreters[idx];
      this._textarea.value = interp.source;
      this._showError(interp.compileError);
    }
  }

  private _apply(): void {
    const src = this._textarea.value;
    let ok: boolean;
    if (this._selected === this._fleetTabIdx()) {
      ok = this._fleet.setScript(src);
      this._showError(this._fleet.compileError);
    } else {
      const interp = this._interpreters[this._selected];
      ok = interp.setScript(src);
      this._showError(interp.compileError);
    }

    if (ok) {
      this._applyBtn.textContent = '✓ APPLIED';
      this._applyBtn.classList.add('success');
      setTimeout(() => {
        this._applyBtn.textContent = '▶ APPLY';
        this._applyBtn.classList.remove('success');
      }, 1200);
    }
  }

  private _reset(): void {
    if (this._selected === this._fleetTabIdx()) {
      this._fleet.resetToDefault();
      this._textarea.value = this._fleet.source;
      this._showError(null);
    } else {
      const interp = this._interpreters[this._selected];
      interp.resetToDefault();
      this._textarea.value = interp.source;
      this._showError(null);
    }
  }

  private _showError(err: string | null): void {
    this._errEl.textContent = err ? `✗ ${err.slice(0, 80)}` : '';
    this._textarea.classList.toggle('has-error', !!err);
  }
}
