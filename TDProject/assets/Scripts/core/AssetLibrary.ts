import { Prefab, resources } from 'cc';

/**
 * 资源库（服务层）。
 *
 * 统一封装 resources 目录下的预制体加载与缓存：
 * - 按相对路径加载，不使用 UUID，方便策划直接看配置；
 * - 同一路径只真正加载一次，后续直接命中缓存；
 * - 新增怪物、塔、子弹时，只需在 GameConfig 中补一条路径。
 */
export class AssetLibrary {
    private readonly prefabCache = new Map<string, Prefab>();

    /** 加载单个预制体（带缓存）。 */
    public loadPrefab(path: string): Promise<Prefab> {
        const cached = this.prefabCache.get(path);
        if (cached) {
            return Promise.resolve(cached);
        }

        return new Promise<Prefab>((resolve, reject) => {
            resources.load(path, Prefab, (loadError, prefab) => {
                if (loadError || !prefab) {
                    reject(loadError || new Error(`找不到预制体 ${path}`));
                    return;
                }
                this.prefabCache.set(path, prefab);
                resolve(prefab);
            });
        });
    }

    /**
     * 批量加载预制体，并按传入的键生成映射。
     *
     * @param entries [键, resources 相对路径] 列表
     * @returns 键到预制体的映射（全部加载成功后才会返回）
     */
    public async loadPrefabEntries<T extends string>(
        entries: ReadonlyArray<readonly [T, string]>,
    ): Promise<Partial<Record<T, Prefab>>> {
        const prefabs = await Promise.all(entries.map(([, path]) => this.loadPrefab(path)));
        const result: Partial<Record<T, Prefab>> = {};
        entries.forEach(([key], index) => {
            result[key] = prefabs[index];
        });
        return result;
    }
}
