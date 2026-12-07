import { Animation, AnimationClip, Node } from 'cc';

/**
 * 动画工具（公共层）。
 *
 * 怪物和塔都使用 Creator 的 Animation 组件，且都面临同样的两个问题：
 * 1. 动画组件可能挂在根节点，也可能挂在子节点（模型容器）上；
 * 2. 动画剪辑在资源里的命名可能带 `.animation` 后缀。
 * 把这两件事集中到这里，避免每个实体重复实现。
 */

/** 在节点自身或子节点中查找 Animation 组件。 */
export function findAnimation(node: Node): Animation | null {
    return node.getComponent(Animation) || node.getComponentInChildren(Animation);
}

/**
 * 播放指定名称的动画剪辑。
 *
 * @param animation   Animation 组件，允许为空（模型没有动画时直接忽略）
 * @param name        剪辑名称，例如 Walk / Death / Attack
 * @param wrapMode    循环方式（行走循环、死亡单次等）
 * @param fadeDuration 大于 0 时使用淡入切换，否则立即播放
 * @param playbackSpeed 播放速度倍率（脚步动画随个体速度浮动）
 * @returns 剪辑时长；找不到对应剪辑时返回 0
 */
export function playAnimation(
    animation: Animation | null,
    name: string,
    wrapMode: AnimationClip.WrapMode,
    fadeDuration = 0,
    playbackSpeed = 1,
): number {
    if (!animation || !name) {
        return 0;
    }

    // 兼容 Creator 导出时可能出现的 `Walk.animation` 命名。
    const clip = animation.clips.find((item) => item && (item.name === name || item.name === `${name}.animation`));
    if (!clip) {
        return 0;
    }

    const state = animation.getState(clip.name) || animation.createState(clip, clip.name);
    state.wrapMode = wrapMode;
    state.speed = playbackSpeed;

    if (fadeDuration > 0) {
        animation.crossFade(clip.name, fadeDuration);
    } else {
        animation.play(clip.name);
    }
    return state.duration;
}
