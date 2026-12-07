import { _decorator, Component, geometry, MeshRenderer, Node } from 'cc';
import type { GameManager } from './GameManager';

const { ccclass } = _decorator;

@ccclass('BuildSpot')
export class BuildSpot extends Component {
    public towerNode: Node | null = null;
    private manager: GameManager | null = null;

    public initialize(manager: GameManager): void {
        this.manager = manager;
    }

    public get isOccupied(): boolean {
        return !!this.towerNode;
    }

    public getHitDistance(ray: geometry.Ray): number {
        if (this.isOccupied || !this.manager || this.manager.isGameOver) {
            return Number.MAX_VALUE;
        }

        let nearest = Number.MAX_VALUE;
        const renderers = this.node.getComponentsInChildren(MeshRenderer);
        for (const renderer of renderers) {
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
