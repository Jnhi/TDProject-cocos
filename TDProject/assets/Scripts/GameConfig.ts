export type EnemyType = 'Goblin' | 'Skeleton' | 'Wolf' | 'Orc' | 'Bat' | 'Slime' | 'Golem';
export type TowerType = 'Archer' | 'Cannon';

export interface EnemyConfig {
    prefabPath: string;
    maxHp: number;
    speed: number;
    reward: number;
    castleDamage: number;
    aimHeight: number;
}

export interface TowerConfig {
    prefabPath: string;
    projectilePath: string;
    cost: number;
    damage: number;
    range: number;
    attackInterval: number;
    projectileSpeed: number;
    splashRadius: number;
    muzzleHeight: number;
    idleAnimation: string;
    attackAnimation: string;
}

export interface WaveBatch {
    enemyType: EnemyType;
    count: number;
}

export interface WaveConfig {
    hpMultiplier: number;
    batchInterval: number;
    batches: WaveBatch[];
}

export const INITIAL_COINS = 200;
export const INITIAL_CASTLE_HP = 20;
export const FIRST_WAVE_DELAY = 4;
export const NEXT_WAVE_DELAY = 4;

// 同一批怪物同时生成，以四列多排阵型避免在出生点重叠。
export const FORMATION_COLUMNS = 4;
export const FORMATION_LANE_SPACING = 0.42;
export const FORMATION_ROW_SPACING = 0.85;

// 相机控制参数：距离越小画面越近，启动时自动使用 maxDistance。
export const CAMERA_CONFIG = {
    minDistance: 10,
    maxDistance: 26.152,
    mouseWheelZoomStep: 2,
    pinchZoomSpeed: 0.05,
    zoomSmoothness: 12,
    dragSpeed: 0.015,
    dragThreshold: 5,
    clickSuppressionMs: 150,
    groundHeight: 0,
    dragBounds: {
        minX: 0,
        maxX: 18,
        minZ: 0,
        maxZ: 18,
    },
};

export const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
    Goblin: { prefabPath: 'EnemyFabs/Goblin', maxHp: 60, speed: 1.4, reward: 8, castleDamage: 1, aimHeight: 0.55 },
    Skeleton: { prefabPath: 'EnemyFabs/Skeleton', maxHp: 100, speed: 1.1, reward: 11, castleDamage: 1, aimHeight: 0.6 },
    Wolf: { prefabPath: 'EnemyFabs/Wolf', maxHp: 75, speed: 2.1, reward: 11, castleDamage: 1, aimHeight: 0.45 },
    Orc: { prefabPath: 'EnemyFabs/Orc', maxHp: 220, speed: 0.95, reward: 20, castleDamage: 2, aimHeight: 0.75 },
    Bat: { prefabPath: 'EnemyFabs/Bat', maxHp: 70, speed: 1.9, reward: 10, castleDamage: 1, aimHeight: 0.8 },
    Slime: { prefabPath: 'EnemyFabs/Slime', maxHp: 160, speed: 0.8, reward: 15, castleDamage: 1, aimHeight: 0.4 },
    Golem: { prefabPath: 'EnemyFabs/Golem', maxHp: 450, speed: 0.65, reward: 35, castleDamage: 3, aimHeight: 0.9 },
};

export const TOWER_CONFIGS: Record<TowerType, TowerConfig> = {
    Archer: {
        prefabPath: 'TowerFabs/ArcherTower',
        projectilePath: 'TowerFabs/Arrow',
        cost: 70,
        damage: 25,
        range: 5.5,
        attackInterval: 0.65,
        projectileSpeed: 18,
        splashRadius: 0,
        muzzleHeight: 1.25,
        idleAnimation: 'Idle',
        attackAnimation: 'Attack',
    },
    Cannon: {
        prefabPath: 'TowerFabs/CannonTower',
        projectilePath: 'TowerFabs/Bomb',
        cost: 100,
        damage: 55,
        range: 4.8,
        attackInterval: 1.5,
        projectileSpeed: 9,
        splashRadius: 1.8,
        muzzleHeight: 1.35,
        idleAnimation: '',
        attackAnimation: 'Fire',
    },
};

// 第一批即生成 5 只，之后每 5 秒生成一批，第一波总计 40 只。
export const WAVE_CONFIGS: WaveConfig[] = [
    {
        hpMultiplier: 1,
        batchInterval: 5,
        batches: [
            { enemyType: 'Goblin', count: 5 },
            { enemyType: 'Goblin', count: 10 },
            { enemyType: 'Goblin', count: 15 },
            { enemyType: 'Goblin', count: 20 },
        ],
    },
    {
        hpMultiplier: 1.1,
        batchInterval: 5,
        batches: [
            { enemyType: 'Skeleton', count: 10 },
            { enemyType: 'Goblin', count: 15 },
            { enemyType: 'Wolf', count: 10 },
            { enemyType: 'Skeleton', count: 15 },
        ],
    },
    {
        hpMultiplier: 1.25,
        batchInterval: 5,
        batches: [
            { enemyType: 'Wolf', count: 15 },
            { enemyType: 'Orc', count: 10 },
            { enemyType: 'Slime', count: 15 },
            { enemyType: 'Skeleton', count: 20 },
        ],
    },
    {
        hpMultiplier: 1.4,
        batchInterval: 5,
        batches: [
            { enemyType: 'Bat', count: 15 },
            { enemyType: 'Slime', count: 15 },
            { enemyType: 'Orc', count: 15 },
            { enemyType: 'Golem', count: 5 },
        ],
    },
    {
        hpMultiplier: 1.6,
        batchInterval: 5,
        batches: [
            { enemyType: 'Wolf', count: 20 },
            { enemyType: 'Orc', count: 20 },
            { enemyType: 'Golem', count: 10 },
            { enemyType: 'Skeleton', count: 20 },
        ],
    },
];
