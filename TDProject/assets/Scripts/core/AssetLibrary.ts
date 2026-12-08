import { Asset, Constructor, Prefab, resources } from 'cc';

/**
 * 资源库（服务层）。
 *
 * 这是项目内唯一允许直接调用 `resources.load/release` 的地方：
 * - 按相对路径加载，不使用 UUID；
 * - 同路径共享缓存，避免业务层重复持有预制体；
 * - 提供显式 release，场景切换或重开关卡时可以统一释放。
 */
export class AssetLibrary {
    private readonly assetCache = new Map<string, Asset>();

    /** 加载任意 resources 资源（带缓存）。 */
    public load<T extends Asset>(path: string, type: Constructor<T>): Promise<T> {
        const cached = this.assetCache.get(path);
        if (cached) {
            return Promise.resolve(cached as T);
        }

        return new Promise<T>((resolve, reject) => {
            resources.load(path, type, (loadError, asset) => {
                if (loadError || !asset) {
                    reject(loadError || new Error(`找不到资源 ${path}`));
                    return;
                }
                this.assetCache.set(path, asset);
                resolve(asset as T);
            });
        });
    }

    /** 加载单个预制体（带缓存）。 */
    public loadPrefab(path: string): Promise<Prefab> {
        return this.load(path, Prefab);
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

    /** 释放单个路径的资源，并移除本地缓存。 */
    public release(path: string): void {
        if (!this.assetCache.has(path)) {
            return;
        }
        resources.release(path);
        this.assetCache.delete(path);
    }

    /** 释放本资源库加载过的所有资源。 */
    public releaseAll(): void {
        for (const path of this.assetCache.keys()) {
            resources.release(path);
        }
        this.assetCache.clear();
    }
}
