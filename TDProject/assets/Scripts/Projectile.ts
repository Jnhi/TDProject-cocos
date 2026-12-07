import { _decorator, Component, Vec3 } from 'cc';
import type { Enemy } from './Enemy';
import type { GameManager } from './GameManager';
import type { TowerConfig, TowerType } from './GameConfig';

const { ccclass } = _decorator;

@ccclass('Projectile')
export class Projectile extends Component {
    private manager: GameManager | null = null;
    private target: Enemy | null = null;
    private towerType: TowerType = 'Archer';
    private config: TowerConfig | null = null;
    private elapsed = 0;
    private flightDuration = 0;
    private initialized = false;
    private readonly startPosition = new Vec3();
    private readonly targetPosition = new Vec3();
    private readonly nextPosition = new Vec3();
    private readonly direction = new Vec3();

    public initialize(manager: GameManager, towerType: TowerType, config: TowerConfig, target: Enemy): void {
        this.manager = manager;
        this.towerType = towerType;
        this.config = config;
        this.target = target;
        this.startPosition.set(this.node.worldPosition);
        this.target.getAimPosition(this.targetPosition);
        this.flightDuration = Math.max(0.2, Vec3.distance(this.startPosition, this.targetPosition) / config.projectileSpeed);
        this.initialized = true;
    }

    protected update(deltaTime: number): void {
        if (!this.initialized || !this.manager || !this.config) {
            return;
        }
        if (this.manager.isGameOver || this.manager.isCompleted) {
            return;
        }

        this.elapsed += deltaTime;
        if (this.elapsed > 5) {
            this.node.destroy();
            return;
        }

        if (this.target?.isAlive) {
            this.target.getAimPosition(this.targetPosition);
        }

        if (this.towerType === 'Archer') {
            this.updateArrow(deltaTime);
        } else {
            this.updateBomb();
        }
    }

    private updateArrow(deltaTime: number): void {
        if (!this.target?.isAlive || !this.config) {
            this.node.destroy();
            return;
        }

        Vec3.subtract(this.direction, this.targetPosition, this.node.worldPosition);
        const distance = this.direction.length();
        const movement = this.config.projectileSpeed * deltaTime;
        if (distance <= Math.max(0.2, movement)) {
            this.target.takeDamage(this.config.damage);
            this.node.destroy();
            return;
        }

        this.direction.normalize();
        this.nextPosition.set(this.node.worldPosition);
        this.nextPosition.x += this.direction.x * movement;
        this.nextPosition.y += this.direction.y * movement;
        this.nextPosition.z += this.direction.z * movement;
        this.node.setWorldPosition(this.nextPosition);
        this.node.forward = this.direction;
    }

    private updateBomb(): void {
        if (!this.config) {
            return;
        }
        const progress = Math.min(1, this.elapsed / this.flightDuration);
        Vec3.lerp(this.nextPosition, this.startPosition, this.targetPosition, progress);
        this.nextPosition.y += Math.sin(progress * Math.PI) * 1.6;
        this.node.setWorldPosition(this.nextPosition);

        if (progress >= 1) {
            const targets = this.manager?.getEnemiesInRadius(this.targetPosition, this.config.splashRadius) || [];
            for (const enemy of targets) {
                enemy.takeDamage(this.config.damage);
            }
            this.node.destroy();
        }
    }
}
