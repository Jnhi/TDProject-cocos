import type { Prefab } from 'cc';
import {
    COIN_DROP_CONFIG,
    ENEMY_CONFIGS,
    ENEMY_HEALTH_BAR_CONFIG,
    EXPLOSION_CONFIG,
    FROST_CHARGE_CONFIG,
    TOWER_CONFIGS,
} from '../GameConfig';
import type { EnemyType, TowerType } from '../GameConfig';
import type { AssetLibrary } from '../core/AssetLibrary';

/**
 * 预制体目录（运行时索引）。
 *
 * AssetLibrary 负责“加载与缓存”，PrefabCatalog 负责“按业务键建立索引”。
 * GameManager 不再自己持有 6 组 prefab 字段，也不再拼路径。
 */
export class PrefabCatalog {
    public readonly enemies: Partial<Record<EnemyType, Prefab>> = {};
    public readonly towers: Partial<Record<TowerType, Prefab>> = {};
    public readonly towerLevels: Partial<Record<string, Prefab>> = {};
    public readonly projectiles: Partial<Record<TowerType, Prefab>> = {};
    public coin: Prefab | null = null;
    public healthBar: Prefab | null = null;
    public explosion: Prefab | null = null;
    public frostCharge: Prefab | null = null;
    public uiChooseItem: Prefab | null = null;

    public constructor(private readonly assets: AssetLibrary) {}

    /** 一次性加载全部玩法预制体，并写入运行时索引。 */
    public async loadAll(): Promise<void> {
        const enemyTypes = Object.keys(ENEMY_CONFIGS) as EnemyType[];
        const towerTypes = Object.keys(TOWER_CONFIGS) as TowerType[];

        const enemyEntries = enemyTypes
            .map((type) => [type, ENEMY_CONFIGS[type].prefabPath] as const);
        const towerEntries = towerTypes
            .map((type) => [type, TOWER_CONFIGS[type].prefabPath] as const);
        const projectileEntries = towerTypes
            .map((type) => [type, TOWER_CONFIGS[type].projectilePath] as const);

        const towerLevelEntries: Array<readonly [string, string]> = [];
        for (const type of towerTypes) {
            const config = TOWER_CONFIGS[type];
            const paths = [config.prefabPath];
            for (const step of config.upgrades) {
                paths.push(step.prefabPath);
            }
            paths.forEach((path, index) => {
                towerLevelEntries.push([`${type}-${index + 1}`, path]);
            });
        }

        const [
            enemies,
            towers,
            projectiles,
            towerLevels,
            coin,
            healthBar,
            explosion,
            frostCharge,
            uiChooseItem,
        ] = await Promise.all([
            this.assets.loadPrefabEntries(enemyEntries),
            this.assets.loadPrefabEntries(towerEntries),
            this.assets.loadPrefabEntries(projectileEntries),
            this.assets.loadPrefabEntries(towerLevelEntries),
            this.assets.loadPrefab(COIN_DROP_CONFIG.prefabPath),
            this.assets.loadPrefab(ENEMY_HEALTH_BAR_CONFIG.prefabPath),
            this.assets.loadPrefab(EXPLOSION_CONFIG.prefabPath),
            this.assets.loadPrefab(FROST_CHARGE_CONFIG.prefabPath),
            this.assets.loadPrefab('UITowerChooseItem'),
        ]);

        Object.assign(this.enemies, enemies);
        Object.assign(this.towers, towers);
        Object.assign(this.projectiles, projectiles);
        Object.assign(this.towerLevels, towerLevels);
        this.coin = coin;
        this.healthBar = healthBar;
        this.explosion = explosion;
        this.frostCharge = frostCharge;
        this.uiChooseItem = uiChooseItem;
    }
}
