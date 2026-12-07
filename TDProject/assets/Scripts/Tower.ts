import { _decorator, Animation, AnimationClip, Component, Vec3 } from 'cc';
import type { Enemy } from './Enemy';
import type { GameManager } from './GameManager';
import type { TowerConfig, TowerType } from './GameConfig';

const { ccclass } = _decorator;

@ccclass('Tower')
export class Tower extends Component {
    private manager: GameManager | null = null;
    private towerType: TowerType = 'Archer';
    private config: TowerConfig | null = null;
    private animation: Animation | null = null;
    private cooldown = 0;
    private readonly targetDirection = new Vec3();
    private readonly muzzlePosition = new Vec3();
    private readonly playIdle = () => {
        if (this.config?.idleAnimation) {
            this.playAnimation(this.config.idleAnimation, AnimationClip.WrapMode.Loop, 0.1);
        }
    };

    public initialize(manager: GameManager, towerType: TowerType, config: TowerConfig): void {
        this.manager = manager;
        this.towerType = towerType;
        this.config = config;
        this.animation = this.node.getComponent(Animation) || this.node.getComponentInChildren(Animation);
        this.playIdle();
    }

    protected update(deltaTime: number): void {
        if (!this.manager || !this.config || this.manager.isGameOver || this.manager.isCompleted) {
            return;
        }

        this.cooldown = Math.max(0, this.cooldown - deltaTime);
        const target = this.manager.findTarget(this.node.worldPosition, this.config.range);
        if (!target) {
            return;
        }

        Vec3.subtract(this.targetDirection, target.node.worldPosition, this.node.worldPosition);
        this.targetDirection.y = 0;
        if (this.targetDirection.lengthSqr() > 0.0001) {
            this.node.forward = this.targetDirection.normalize();
        }

        if (this.cooldown <= 0) {
            this.fire(target);
            this.cooldown = this.config.attackInterval;
        }
    }

    private fire(target: Enemy): void {
        if (!this.manager || !this.config) {
            return;
        }
        this.muzzlePosition.set(this.node.worldPosition);
        this.muzzlePosition.y += this.config.muzzleHeight;
        this.manager.spawnProjectile(this.towerType, this.config, target, this.muzzlePosition);

        this.unschedule(this.playIdle);
        const attackDuration = this.playAnimation(this.config.attackAnimation, AnimationClip.WrapMode.Normal, 0);
        if (this.config.idleAnimation) {
            this.scheduleOnce(this.playIdle, Math.min(attackDuration || this.config.attackInterval, this.config.attackInterval * 0.8));
        }
    }

    private playAnimation(name: string, wrapMode: AnimationClip.WrapMode, fadeDuration: number): number {
        if (!this.animation || !name) {
            return 0;
        }
        const clip = this.animation.clips.find((item) => item && (item.name === name || item.name === `${name}.animation`));
        if (!clip) {
            return 0;
        }
        const state = this.animation.getState(clip.name) || this.animation.createState(clip, clip.name);
        state.wrapMode = wrapMode;
        if (fadeDuration > 0) {
            this.animation.crossFade(clip.name, fadeDuration);
        } else {
            this.animation.play(clip.name);
        }
        return state.duration;
    }
}
