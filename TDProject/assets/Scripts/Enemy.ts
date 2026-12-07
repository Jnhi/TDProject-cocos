import { _decorator, Animation, AnimationClip, Component, Vec3 } from 'cc';
import type { GameManager } from './GameManager';
import type { EnemyConfig } from './GameConfig';

const { ccclass } = _decorator;

@ccclass('Enemy')
export class Enemy extends Component {
    public isAlive = false;
    public maxHp = 0;
    public hp = 0;
    public speed = 0;
    public reward = 0;
    public castleDamage = 1;
    public aimHeight = 0.5;
    public distanceTravelled = 0;

    private manager: GameManager | null = null;
    private path: Vec3[] = [];
    private segmentIndex = 0;
    private segmentDistance = 0;
    private laneOffset = 0;
    private animation: Animation | null = null;
    private readonly direction = new Vec3(0, 0, 1);
    private readonly nextPosition = new Vec3();

    public initialize(
        manager: GameManager,
        config: EnemyConfig,
        maxHp: number,
        path: Vec3[],
        laneOffset: number,
        startDistance: number,
    ): void {
        this.manager = manager;
        this.maxHp = maxHp;
        this.hp = maxHp;
        this.speed = config.speed;
        this.reward = config.reward;
        this.castleDamage = config.castleDamage;
        this.aimHeight = config.aimHeight;
        this.path = path.map((point) => point.clone());
        this.laneOffset = laneOffset;
        this.segmentDistance = startDistance;
        this.distanceTravelled = startDistance;
        this.isAlive = true;
        this.animation = this.node.getComponent(Animation) || this.node.getComponentInChildren(Animation);
        this.playAnimation('Walk', AnimationClip.WrapMode.Loop, 0.1);
        this.updatePosition();
    }

    protected update(deltaTime: number): void {
        if (!this.isAlive || !this.manager || this.manager.isGameOver || this.manager.isCompleted) {
            return;
        }

        let movement = this.speed * deltaTime;
        this.distanceTravelled += movement;

        while (movement > 0) {
            if (this.segmentIndex >= this.path.length - 1) {
                this.reachCastle();
                return;
            }

            const start = this.path[this.segmentIndex];
            const end = this.path[this.segmentIndex + 1];
            const segmentLength = Vec3.distance(start, end);
            if (segmentLength <= 0.0001) {
                this.segmentIndex += 1;
                this.segmentDistance = 0;
                continue;
            }

            const remaining = segmentLength - this.segmentDistance;
            if (movement < remaining) {
                this.segmentDistance += movement;
                movement = 0;
            } else {
                movement -= remaining;
                this.segmentIndex += 1;
                this.segmentDistance = 0;
            }
        }

        if (this.segmentIndex >= this.path.length - 1) {
            this.reachCastle();
            return;
        }
        this.updatePosition();
    }

    private updatePosition(): void {
        const start = this.path[this.segmentIndex];
        const end = this.path[this.segmentIndex + 1];
        const segmentLength = Vec3.distance(start, end);
        Vec3.subtract(this.direction, end, start).normalize();
        Vec3.lerp(this.nextPosition, start, end, this.segmentDistance / segmentLength);

        // 车道始终位于当前路径段的侧面，转向后仍保持队形。
        this.nextPosition.x -= this.direction.z * this.laneOffset;
        this.nextPosition.z += this.direction.x * this.laneOffset;
        this.node.setWorldPosition(this.nextPosition);
        this.node.forward = this.direction;
    }

    public getAimPosition(out: Vec3): Vec3 {
        out.set(this.node.worldPosition);
        out.y += this.aimHeight;
        return out;
    }

    public takeDamage(amount: number): void {
        if (!this.isAlive) {
            return;
        }
        this.hp = Math.max(0, this.hp - amount);
        if (this.hp <= 0) {
            this.die();
        }
    }

    private die(): void {
        if (!this.isAlive) {
            return;
        }
        this.isAlive = false;
        this.manager?.onEnemyKilled(this);
        const deathDuration = this.playAnimation('Death', AnimationClip.WrapMode.Normal, 0.05);
        this.scheduleOnce(() => this.node.destroy(), Math.max(0.25, deathDuration) + 0.1);
    }

    private reachCastle(): void {
        if (!this.isAlive) {
            return;
        }
        this.isAlive = false;
        this.manager?.onEnemyEscaped(this);
        this.node.destroy();
    }

    private playAnimation(name: string, wrapMode: AnimationClip.WrapMode, fadeDuration: number): number {
        if (!this.animation) {
            return 0;
        }
        const clip = this.animation.clips.find((item) => item && (item.name === name || item.name === `${name}.animation`));
        if (!clip) {
            return 0;
        }
        const state = this.animation.getState(clip.name) || this.animation.createState(clip, clip.name);
        state.wrapMode = wrapMode;
        this.animation.crossFade(clip.name, fadeDuration);
        return state.duration;
    }
}
