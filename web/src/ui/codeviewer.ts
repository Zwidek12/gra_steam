import { DroneState } from '../engine/types.js';
import { Drone } from '../engine/drone.js';

// ── Script source (displayed in the Code Viewer panel) ────────────────────────
//   Each entry: [lineText, DroneState | null]
//   null = always dim / not active

interface ScriptLine {
  html:        string;       // pre-highlighted HTML for display
  activeState: DroneState | null;
}

const LINES: ScriptLine[] = [
  { html: `<span class="kw">function</span> <span class="fn">onTick</span>(tick) {`,                                  activeState: null },
  { html: ``,                                                                                                           activeState: null },
  { html: `  <span class="cm">// ── STATION ────────────────────────────────────</span>`,                             activeState: null },
  { html: `  <span class="kw">if</span> (state == <span class="str">"DOCKED_AT_STATION"</span>) {`,                   activeState: DroneState.DOCKED_AT_STATION },
  { html: `    <span class="kw">if</span> (fuel < MAX_FUEL && credits > <span class="num">0</span>)`,                 activeState: DroneState.DOCKED_AT_STATION },
  { html: `      drone.<span class="fn">refuel</span>();`,                                                             activeState: DroneState.DOCKED_AT_STATION },
  { html: `    <span class="kw">if</span> (orbit.<span class="fn">isWindowOpen</span>())`,                            activeState: DroneState.DOCKED_AT_STATION },
  { html: `      drone.<span class="fn">flyToAsteroid</span>();`,                                                      activeState: DroneState.DOCKED_AT_STATION },
  { html: `  }`,                                                                                                        activeState: null },
  { html: ``,                                                                                                           activeState: null },
  { html: `  <span class="cm">// ── TRANSIT ─────────────────────────────────────</span>`,                            activeState: null },
  { html: `  <span class="kw">if</span> (state == <span class="str">"FLYING_TO_ASTEROID"</span>) {`,                  activeState: DroneState.FLYING_TO_ASTEROID },
  { html: `    <span class="cm">// intercept trajectory active…</span>`,                                               activeState: DroneState.FLYING_TO_ASTEROID },
  { html: `  }`,                                                                                                        activeState: null },
  { html: `  <span class="kw">if</span> (state == <span class="str">"FLYING_TO_STATION"</span>) {`,                   activeState: DroneState.FLYING_TO_STATION  },
  { html: `    <span class="cm">// returning with cargo…</span>`,                                                      activeState: DroneState.FLYING_TO_STATION  },
  { html: `  }`,                                                                                                        activeState: null },
  { html: ``,                                                                                                           activeState: null },
  { html: `  <span class="cm">// ── ASTEROID ────────────────────────────────────</span>`,                            activeState: null },
  { html: `  <span class="kw">if</span> (state == <span class="str">"DOCKED_AT_ASTEROID"</span>) {`,                  activeState: DroneState.DOCKED_AT_ASTEROID },
  { html: `    <span class="kw">if</span> (cargo == <span class="num">0</span>) drone.<span class="fn">load</span>();`, activeState: DroneState.LOADING           },
  { html: `    <span class="kw">else</span>          drone.<span class="fn">flyToStation</span>();`,                   activeState: DroneState.DOCKED_AT_ASTEROID },
  { html: `  }`,                                                                                                        activeState: null },
  { html: ``,                                                                                                           activeState: null },
  { html: `  <span class="cm">// ── QUEUE ───────────────────────────────────────</span>`,                             activeState: null },
  { html: `  <span class="kw">if</span> (state == <span class="str">"WAITING_FOR_DOCK"</span>) {`,                    activeState: DroneState.WAITING_FOR_DOCK  },
  { html: `    <span class="cm">// idle drain: -0.10 fuel/tick</span>`,                                               activeState: DroneState.WAITING_FOR_DOCK  },
  { html: `  }`,                                                                                                        activeState: null },
  { html: `}`,                                                                                                          activeState: null },
];

/** Code viewer: shows the player script with active lines highlighted per drone. */
export class CodeViewer {
  private _el: HTMLElement;

  constructor(containerId: string) {
    const el = document.getElementById(containerId);
    if (!el) throw new Error(`#${containerId} not found`);
    this._el = el;
    this._render([null, null]);
  }

  update(drones: Drone[]): void {
    this._render(drones.map(d => d.state));
  }

  private _render(states: Array<DroneState | null>): void {
    this._el.innerHTML = LINES.map((line, i) => {
      const activeFor: number[] = [];
      states.forEach((s, si) => {
        if (s !== null && line.activeState === s) activeFor.push(si);
      });

      let rowCls = 'cv-line';
      let indicator = '  ';
      if (activeFor.length > 0) {
        rowCls += ' cv-active';
        indicator = activeFor.includes(0) && activeFor.includes(1) ? '●●'
                  : activeFor.includes(0) ? '<span class="dot-a">▶ </span>'
                  : '<span class="dot-b">▶ </span>';
      }

      return `<div class="${rowCls}">
        <span class="cv-num">${String(i + 1).padStart(2, ' ')}</span>
        <span class="cv-ind">${indicator}</span>
        <span class="cv-code">${line.html || ' '}</span>
      </div>`;
    }).join('');
  }
}
