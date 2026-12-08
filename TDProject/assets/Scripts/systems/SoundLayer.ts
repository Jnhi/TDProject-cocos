import { AudioClip, AudioSource, game, Node, warn } from 'cc';
import { SOUND_PATHS } from '../GameConfig';
import type { SoundId } from '../GameConfig';
import { AssetLibrary } from '../core/AssetLibrary';

/**
 * 音效层（SoundLayer）。
 *
 * 目标：
 * - 玩法代码只传 SoundId，不直接碰 AudioSource / 资源路径；
 * - 没有音频文件时全部调用都是 no-op，后续补资源无需改玩法；
 * - 使用持久化根节点，跨场景切换仍可播放。
 */
export class SoundLayer {
    private static instanceValue: SoundLayer | null = null;

    public static get instance(): SoundLayer {
        if (!this.instanceValue) {
            this.instanceValue = new SoundLayer();
        }
        return this.instanceValue;
    }

    private audioSource: AudioSource | null = null;
    private readonly assets = new AssetLibrary();
    private readonly clips = new Map<SoundId, AudioClip>();
    private initialized = false;
    private sfxVolume = 1;

    /** 在 GameManager 初始化阶段调用一次。 */
    public init(): void {
        if (this.initialized) {
            return;
        }
        this.initialized = true;

        const root = new Node('SoundLayer');
        this.audioSource = root.addComponent(AudioSource);
        game.addPersistRootNode(root);

        void this.preload();
    }

    /** 设置音效音量倍率（0~1）。 */
    public setSfxVolume(volume: number): void {
        this.sfxVolume = Math.min(1, Math.max(0, volume));
    }

    /** 播放音效；资源未配置或加载失败时静默跳过。 */
    public play(id: SoundId, volumeScale = 1): void {
        const clip = this.clips.get(id);
        if (!clip || !this.audioSource) {
            return;
        }
        this.audioSource.playOneShot(clip, this.sfxVolume * volumeScale);
    }

    private async preload(): Promise<void> {
        const ids = Object.keys(SOUND_PATHS) as SoundId[];
        if (ids.length === 0) {
            return;
        }

        await Promise.all(ids.map(async (id) => {
            const path = SOUND_PATHS[id];
            if (!path) {
                return;
            }
            try {
                const clip = await this.assets.load(path, AudioClip);
                this.clips.set(id, clip);
            } catch (loadError) {
                warn(`[SoundLayer] 加载音效 ${id} 失败：${String(loadError)}`);
            }
        }));
    }

    private constructor() {}
}
