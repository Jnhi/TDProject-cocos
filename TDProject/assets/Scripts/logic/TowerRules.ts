import { TOWER_CONFIGS, TOWER_MAX_LEVEL, getTowerUpgradeCost } from '../GameConfig';
import type { TowerType } from '../GameConfig';

/**
 * 防御塔规则（纯函数）。
 *
 * View 只负责显示规则结果，GameManager 只负责编排；合法性判断集中在这里。
 */
export interface TowerRuleResult {
    ok: boolean;
    reason: 'ok' | 'occupied' | 'insufficient-coins' | 'max-level' | 'missing-model' | 'no-tower';
}

const OK: TowerRuleResult = { ok: true, reason: 'ok' };

export function canBuildTower(towerType: TowerType, occupied: boolean, coins: number): TowerRuleResult {
    if (occupied) {
        return { ok: false, reason: 'occupied' };
    }
    if (!TOWER_CONFIGS[towerType]) {
        return { ok: false, reason: 'no-tower' };
    }
    if (coins < TOWER_CONFIGS[towerType].cost) {
        return { ok: false, reason: 'insufficient-coins' };
    }
    return OK;
}

export function canUpgradeTower(
    towerType: TowerType,
    level: number,
    coins: number,
    hasPrefab: boolean,
): TowerRuleResult {
    if (level >= TOWER_MAX_LEVEL) {
        return { ok: false, reason: 'max-level' };
    }
    if (!hasPrefab) {
        return { ok: false, reason: 'missing-model' };
    }
    if (coins < getTowerUpgradeCost(towerType, level)) {
        return { ok: false, reason: 'insufficient-coins' };
    }
    return OK;
}

export function canRecycleTower(hasTower: boolean): TowerRuleResult {
    return hasTower ? OK : { ok: false, reason: 'no-tower' };
}
