import { INITIAL_CASTLE_HP, INITIAL_COINS, getTowerRefund } from '../GameConfig';
import type { TowerType } from '../GameConfig';

/**
 * 经济与城堡耐久服务（纯逻辑，不依赖 cc）。
 *
 * 所有金币收支、耐久结算都从这里走，避免规则散落在 UI / 实体回调里。
 */
export class EconomyService {
    private currentCoins = INITIAL_COINS;
    private currentCastleHp = INITIAL_CASTLE_HP;

    public get coins(): number {
        return this.currentCoins;
    }

    public get castleHp(): number {
        return this.currentCastleHp;
    }

    public canAfford(cost: number): boolean {
        return this.currentCoins >= cost;
    }

    /** 扣除金币；余额不足时返回 false 且不修改状态。 */
    public spend(cost: number): boolean {
        if (!this.canAfford(cost)) {
            return false;
        }
        this.currentCoins -= cost;
        return true;
    }

    public grant(amount: number): void {
        this.currentCoins += Math.max(0, amount);
    }

    /** 回收返还：按类型与等级计算，避免调用方自己写退款公式。 */
    public refundTower(towerType: TowerType, level: number): number {
        const refund = getTowerRefund(towerType, level);
        this.grant(refund);
        return refund;
    }

    /** 结算城堡伤害，返回结算后的耐久。 */
    public applyCastleDamage(damage: number): number {
        this.currentCastleHp = Math.max(0, this.currentCastleHp - Math.max(0, damage));
        return this.currentCastleHp;
    }

    public reset(): void {
        this.currentCoins = INITIAL_COINS;
        this.currentCastleHp = INITIAL_CASTLE_HP;
    }
}
