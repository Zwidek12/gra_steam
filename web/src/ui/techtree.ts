import {
  ALL_UPGRADES, UpgradeStore, UpgradeContext, UpgradeCategory,
  CATEGORY_LABELS, CATEGORY_COLORS,
} from '../engine/upgrades.js';

const CATEGORIES: UpgradeCategory[] = ['hardware', 'software', 'infrastructure', 'survey', 'fleet'];

export class TechTree {
  private _el:    HTMLElement;
  private _store: UpgradeStore;
  private _ctx:   UpgradeContext;

  constructor(modalId: string, store: UpgradeStore, ctx: UpgradeContext) {
    const el = document.getElementById(modalId);
    if (!el) throw new Error(`#${modalId} not found`);
    this._el    = el;
    this._store = store;
    this._ctx   = ctx;

    // Close on backdrop click
    this._el.addEventListener('click', (e) => {
      if (e.target === this._el) this.hide();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.hide();
    });
  }

  show(credits: number): void {
    this._render(credits);
    this._el.style.display = 'flex';
  }

  hide(): void {
    this._el.style.display = 'none';
  }

  /** Re-render visible badge counts (called each tick from App). */
  refreshBadge(credits: number, badgeId: string): void {
    const badge = document.getElementById(badgeId);
    if (!badge) return;
    const count = this._store.availableCount(credits);
    badge.textContent = count > 0 ? String(count) : '';
    badge.style.display = count > 0 ? 'inline-flex' : 'none';
  }

  // ── Private rendering ─────────────────────────────────────────────────────

  private _render(credits: number): void {
    const content = this._el.querySelector('.tt-content') as HTMLElement;
    if (!content) return;

    content.innerHTML = CATEGORIES.map(cat => this._renderCategory(cat, credits)).join('');

    // Attach purchase handlers — always use live credits so multiple buys work
    content.querySelectorAll('.tt-buy-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset['id'];
        if (!id) return;
        const live = this._ctx.world.credits;
        if (this._store.purchase(id, live, this._ctx)) {
          this._render(this._ctx.world.credits);
        }
      });
    });
  }

  private _renderCategory(cat: UpgradeCategory, credits: number): string {
    const color    = CATEGORY_COLORS[cat];
    const label    = CATEGORY_LABELS[cat];
    const upgrades = ALL_UPGRADES.filter(u => u.category === cat)
                                  .sort((a, b) => a.tier - b.tier);

    const nodes = upgrades.map((u, i) => {
      const purchased = this._store.isPurchased(u.id);
      const unlocked  = this._store.isUnlocked(u.id);
      const canAfford = credits >= u.cost;
      const isNext    = !purchased && unlocked;

      let cls = 'tt-node';
      if (purchased)                          cls += ' tt-purchased';
      else if (!unlocked)                     cls += ' tt-locked';
      else if (isNext && canAfford)           cls += ' tt-available';
      else if (isNext && !canAfford)          cls += ' tt-expensive';

      const connector = i > 0 ? '<div class="tt-connector"></div>' : '';
      const reqLabel  = u.requires.length > 0 && !purchased
        ? `<div class="tt-requires">Requires: ${u.requires.map(id => ALL_UPGRADES.find(x => x.id === id)?.name ?? id).join(', ')}</div>`
        : '';

      const btnHtml = purchased
        ? `<div class="tt-status-done">PURCHASED</div>`
        : !unlocked
          ? `<div class="tt-status-locked">LOCKED</div>`
          : `<button class="tt-buy-btn ${canAfford ? 'tt-btn-ready' : 'tt-btn-poor'}" data-id="${u.id}">
               ${canAfford ? 'BUY' : 'INSUFFICIENT CR'}
             </button>`;

      return `
        ${connector}
        <div class="${cls}" style="--cat-color: ${color}">
          <div class="tt-node-name">${u.name}</div>
          <div class="tt-node-desc">${u.desc}</div>
          <div class="tt-node-detail">${u.detail}</div>
          ${reqLabel}
          <div class="tt-node-footer">
            <span class="tt-cost">${u.cost.toLocaleString()} cr</span>
            ${btnHtml}
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="tt-column">
        <div class="tt-cat-header" style="color: ${color}; border-color: ${color}">
          ${label}
        </div>
        <div class="tt-nodes">${nodes}</div>
      </div>
    `;
  }
}
