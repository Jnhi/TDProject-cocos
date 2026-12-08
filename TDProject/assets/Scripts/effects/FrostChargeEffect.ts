import { _decorator, Component, instantiate, Node, ParticleSystem, Prefab, Vec3 } from 'cc';

const { ccclass } = _decorator;

/** 聚气时炸弹的自转速度（度/秒）。 */
const BOMB_SPIN_SPEED = 1080;

/**
 * 冰霜塔聚气特效。
 *
 * 播放冰霜聚气粒子，同时把真正的冰霜炸弹预生成在 ShootNode 挂点，绕自身 Z 轴滚转；
 * 聚气结束后把炸弹交回战斗系统，由 Projectile 负责 -Z 正面朝敌人直射。
 */
@ccclass('FrostChargeEffect')
export class FrostChargeEffect extends Component {
    private particle: ParticleSystem | null = null;
    private bombNode: Node | null = null;
    private readonly bombPosition = new Vec3();
    private onComplete: ((bombNode: Node | null) => void) | null = null;

    private elapsed = 0;
    private duration = 0.45;
    private spinAngle = 0;
    private finished = false;

    /** particlePrefab 可为空；bombPrefab 是真正的冰霜子弹，先旋转后交回发射逻辑。 */
    public initialize(
        particlePrefab: Prefab | null,
        bombPrefab: Prefab | null,
        bombPosition: Vec3,
        duration: number,
        onComplete: (bombNode: Node | null) => void,
    ): void {
        this.duration = Math.max(0.1, duration);
        this.onComplete = onComplete;
        this.bombPosition.set(bombPosition);
        this.playParticle(particlePrefab);
        this.spawnBomb(bombPrefab);
    }

    protected update(deltaTime: number): void {
        if (this.finished) {
            return;
        }

        this.elapsed += deltaTime;
        this.spinBomb(deltaTime);
        if (this.elapsed >= this.duration) {
            this.complete();
        }
    }

    private playParticle(prefab: Prefab | null): void {
        if (!prefab) {
            return;
        }

        const particleNode = instantiate(prefab);
        particleNode.parent = this.node;
        particleNode.setPosition(0, 0, 0);

        this.particle = particleNode.getComponent(ParticleSystem);
        if (!this.particle) {
            return;
        }

        this.particle.stop();
        this.particle.clear();
        this.particle.duration = this.duration;
        this.particle.loop = false;
        this.particle.playOnAwake = false;
        this.particle.play();
    }

    private spawnBomb(prefab: Prefab | null): void {
        if (!prefab) {
            return;
        }

        const bomb = instantiate(prefab);
        bomb.parent = this.node;
        bomb.setPosition(0, 0, 0);
        bomb.setWorldPosition(this.bombPosition);
        bomb.setRotationFromEuler(0, 0, 0);
        this.bombNode = bomb;
        this.spinAngle = 0;
    }

    /** 聚气期间绕自身 Z 轴滚转，形成陀螺感。 */
    private spinBomb(deltaTime: number): void {
        if (!this.bombNode) {
            return;
        }

        this.spinAngle = (this.spinAngle + BOMB_SPIN_SPEED * deltaTime) % 360;
        this.bombNode.setRotationFromEuler(0, 0, this.spinAngle);
    }

    private complete(): void {
        this.finished = true;
        if (this.particle) {
            this.particle.stop();
            this.particle.clear();
            this.particle = null;
        }

        const callback = this.onComplete;
        this.onComplete = null;

        // 炸弹改为挂在 projectileRoot 下，保持自身世界位置后再交给 Projectile。
        const bomb = this.bombNode;
        this.bombNode = null;
        if (bomb && this.node.parent) {
            const worldPosition = new Vec3();
            bomb.getWorldPosition(worldPosition);
            bomb.parent = this.node.parent;
            bomb.setWorldPosition(worldPosition);
        }

        this.node.destroy();
        if (callback) {
            callback(bomb);
        }
    }
}
