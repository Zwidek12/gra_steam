/**
 * Reputation system — tracks player standing with Alfa-1 command.
 * Higher tiers unlock passive bonuses applied through the WorldSimulator.
 */

export type RepTier = 'UNKNOWN' | 'ROOKIE' | 'TRUSTED' | 'ELITE' | 'LEGEND';

export interface RepTierDef {
  name:          RepTier;
  threshold:     number;   // points needed
  stars:         number;   // star display (out of 5)
  color:         string;
  priceBonus:    number;   // multiplier added to iron sell price (e.g. 0.1 = +10%)
  fuelDiscount:  number;   // subtracted from fuelCostMult (e.g. 0.1 = -10%)
  description:   string;
}

export const REP_TIERS: RepTierDef[] = [
  { name: 'UNKNOWN', threshold: 0,    stars: 1, color: '#4a5a6a', priceBonus: 0,   fuelDiscount: 0,   description: 'No history.' },
  { name: 'ROOKIE',  threshold: 50,   stars: 2, color: '#b0bec5', priceBonus: 0,   fuelDiscount: 0,   description: 'Newcomer pilot, first runs completed.' },
  { name: 'TRUSTED', threshold: 200,  stars: 3, color: '#00d4ff', priceBonus: 0.1, fuelDiscount: 0,   description: '+10% sell price on all deliveries.' },
  { name: 'ELITE',   threshold: 600,  stars: 4, color: '#ffd740', priceBonus: 0.2, fuelDiscount: 0.1, description: '+20% sell price, −10% fuel cost.' },
  { name: 'LEGEND',  threshold: 1500, stars: 5, color: '#ff44cc', priceBonus: 0.3, fuelDiscount: 0.2, description: '+30% sell price, −20% fuel cost, contracts unlocked.' },
];

export class ReputationSystem {
  points: number = 0;

  get tier(): RepTierDef {
    let t = REP_TIERS[0];
    for (const rt of REP_TIERS) {
      if (this.points >= rt.threshold) t = rt;
    }
    return t;
  }

  get tierName(): RepTier { return this.tier.name; }

  /** Call once per delivery. Returns points gained. */
  recordDelivery(cargoUnits: number): number {
    const gained = 1 + Math.floor(cargoUnits / 50);
    this.points += gained;
    return gained;
  }

  /** Effective price multiplier to apply (stacks on top of base). */
  get priceMultiplier(): number { return 1.0 + this.tier.priceBonus; }

  /** Effective fuel cost multiplier (0.9 = -10%). */
  get fuelCostMultiplier(): number { return 1.0 - this.tier.fuelDiscount; }

  starsDisplay(): string {
    const n = this.tier.stars;
    return '★'.repeat(n) + '☆'.repeat(5 - n);
  }
}
