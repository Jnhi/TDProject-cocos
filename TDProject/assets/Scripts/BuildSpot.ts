import { _decorator, Component, geometry, MeshRenderer, Node } from 'cc';
import type { BattleContext } from './core/BattleContext';

const { ccclass } = _decorator;

/**
 * 建塔位。
 *
 * 场景中 Node/Tower 下的每个基座在运行时挂上该组件：
 * - 检测点击射线是否命中基座模型；
 * - 记录该位置是否已被塔占用。
 *
 * 点击坐标到基座的距离由基座所有 MeshRenderer 的世界包围盒计算，
 * 因此不依赖碰撞体配置，换模型也能直接复用。
 */
@ccclass('BuildSpot')
export class BuildSpot extends Component {
    /** 已建造的塔节点；为空表示该位置可建塔。 */
    public towerNode: Node | null = null;

    private context: BattleContext | null = null;
    private renderers: MeshRenderer[] = [];

    public initialize(context: BattleContext): void {
        this.context = context;
        this.refreshRenderers();
    }

    /** 是否已被占用。 */
    public get isOccupied(): boolean {
        return !!this.towerNode;
    }

    /** 建造、升级或回收后重算可点击模型（包含塔身）。 */
    public refreshRenderers(): void {
        this.renderers = this.node.getComponentsInChildren(MeshRenderer);
    }

    /**
     * 计算射线命中该基座（含已建造的塔）的距离。
     * 未命中或游戏结束时返回 Number.MAX_VALUE，方便外部取最近值。
     */
    public getHitDistance(ray: geometry.Ray): number {
        if (!this.context || this.context.isGameOver) {
            return Number.MAX_VALUE;
        }

        let nearest = Number.MAX_VALUE;
        for (const renderer of this.renderers) {
            const bounds = renderer.model?.worldBounds;
            if (!bounds) {
                continue;
            }
            const distance = geometry.intersect.rayAABB(ray, bounds);
            if (distance > 0 && distance < nearest) {
                nearest = distance;
            }
        }
        return nearest;
    }
}
