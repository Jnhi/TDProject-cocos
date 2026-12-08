import {
    _decorator,
    Camera,
    Color,
    Component,
    error,
    instantiate,
    Label,
    Node,
    Prefab,
    SpriteRenderer,
    UITransform,
} from 'cc';
import type { Enemy } from '../Enemy';
import { ENEMY_HEALTH_BAR_CONFIG } from '../GameConfig';

const { ccclass } = _decorator;

/** 将数值限制在 0~1。 */
function clamp01(value: number): number {
    return Math.min(1, Math.max(0, value));
}

/** 递归同步节点层，让 RenderRoot2D 下的 Label 也使用主相机可见的 layer。 */
function applyLayerRecursively(node: Node, layer: number): void {
    node.layer = layer;
    for (const child of node.children) {
        applyLayerRecursively(child, layer);
    }
}

/** 递归按名字查找节点。 */
function findNodeByName(node: Node, name: string): Node | null {
    if (node.name === name) {
        return node;
    }
    for (const child of node.children) {
        const found = findNodeByName(child, name);
        if (found) {
            return found;
        }
    }
    return null;
}

/**
 * 敌人 3D 血条。
 *
 * 直接使用 `resources/barHp` 预制体：
 * - bg 节点使用 bar_frame；
 * - SpriteRenderer 节点使用 bar_fill_red。
 *
 * 血条挂在敌人根节点下，每帧同步主相机旋转形成 billboard；
 * 填充条通过缩放 X 轴实现，锚点保持在左端，不做延迟血条。
 */
@ccclass('EnemyHealthBar')
export class EnemyHealthBar extends Component {
    private enemy: Enemy | null = null;
    private camera: Camera | null = null;
    private fillNode: Node | null = null;
    private nameLabel: Label | null = null;
    private fillWidth = 0.6;
    private lastRatio = -1;

    /** 给敌人实例化并绑定血条；已有血条时直接返回。 */
    public static attach(enemy: Enemy, camera: Camera, prefab: Prefab): EnemyHealthBar | null {
        if (!enemy || !enemy.node || !enemy.node.isValid) {
            return null;
        }

        const existing = enemy.node.getComponent(EnemyHealthBar);
        if (existing) {
            return existing;
        }

        const config = ENEMY_HEALTH_BAR_CONFIG;
        const root = instantiate(prefab);
        root.parent = enemy.node;
        root.setPosition(0, enemy.aimHeight + config.heightOffset, 0);
        root.setScale(config.rootScale, config.rootScale, config.rootScale);
        applyLayerRecursively(root, enemy.node.layer);

        // Boss 名字：预制体中已有 RenderRoot2D > txtBossName，代码只负责配置和显隐。
        const nameNode = findNodeByName(root, 'txtBossName');
        const nameLabel = nameNode?.getComponent(Label) || null;
        if (!nameNode || !nameLabel) {
            error('[TowerDefense] barHp 预制体缺少 txtBossName，Boss 名字不会显示。');
        } else {
            nameNode.setPosition(0, 0.3, 0.02);
            nameNode.setScale(0.01, 0.01, 0.01);
            const nameTransform = nameNode.getComponent(UITransform);
            nameTransform?.setContentSize(180, 36);
            nameTransform?.setAnchorPoint(0.5, 0.5);
            nameLabel.string = enemy.displayName || 'BOSS';
            nameLabel.fontSize = 28;
            nameLabel.lineHeight = 32;
            nameLabel.color = new Color(255, 214, 120, 255);
            nameLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
            nameLabel.verticalAlign = Label.VerticalAlign.CENTER;
            nameLabel.overflow = Label.Overflow.SHRINK;
            nameNode.active = enemy.isBoss;
        }

        const fillNode = root.getChildByName('SpriteRenderer');
        if (!fillNode) {
            root.destroy();
            return null;
        }

        const fillRenderer = fillNode.getComponent(SpriteRenderer);
        const frame = fillRenderer?.spriteFrame;
        const pixelsToUnit = frame && frame.pixelsToUnit > 0 ? frame.pixelsToUnit : 100;
        const fillWidth = frame ? frame.originalSize.width / pixelsToUnit : 0.6;

        const healthBar = root.addComponent(EnemyHealthBar);
        healthBar.enemy = enemy;
        healthBar.camera = camera;
        healthBar.fillNode = fillNode;
        healthBar.nameLabel = nameLabel;
        healthBar.fillWidth = fillWidth;
        healthBar.applyRatio(clamp01(enemy.hp / enemy.maxHp));
        return healthBar;
    }

    protected update(): void {
        if (!this.enemy || !this.enemy.node || !this.enemy.node.isValid || !this.enemy.isAlive) {
            this.node.destroy();
            return;
        }

        // 血条作为 billboard 始终面向主相机。
        if (this.camera && this.camera.node) {
            this.node.worldRotation = this.camera.node.worldRotation;
        }

        if (this.nameLabel) {
            const showName = this.enemy.isBoss;
            if (this.nameLabel.node.active !== showName) {
                this.nameLabel.node.active = showName;
            }
            const name = this.enemy.displayName || 'BOSS';
            if (this.nameLabel.string !== name) {
                this.nameLabel.string = name;
            }
        }

        const ratio = clamp01(this.enemy.hp / this.enemy.maxHp);
        if (Math.abs(ratio - this.lastRatio) > 0.001) {
            this.applyRatio(ratio);
        }
    }

    /** 缩放填充条 X 轴，并校正位置让左端对齐。 */
    private applyRatio(ratio: number): void {
        this.lastRatio = ratio;
        if (!this.fillNode) {
            return;
        }

        const width = this.fillWidth * ratio;
        this.fillNode.setScale(ratio, 1, 1);
        this.fillNode.setPosition((width - this.fillWidth) * 0.5, 0, 0.01);
    }
}
