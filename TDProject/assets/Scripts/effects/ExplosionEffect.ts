import { _decorator, Component, instantiate, NodePool, ParticleSystem, Prefab } from 'cc';
import { EXPLOSION_CONFIG } from '../GameConfig';

const { ccclass } = _decorator;

/**
 * 炸弹爆炸特效。
 *
 * 所有粒子属性都在 `ExplosionParticle.prefab` 里配置：
 * 发射器形状、数量、速度、颜色、贴图、GPU 渲染等都由 prefab 决定。
 * 本组件只负责实例化、播放、回收和限制同屏数量。
 */
@ccclass('ExplosionEffect')
export class ExplosionEffect extends Component {
    private prefab: Prefab | null = null;
    private readonly pool = new NodePool();
    private activeCount = 0;

    /** 注入爆炸粒子预制体。 */
    public initialize(prefab: Prefab): void {
        this.prefab = prefab;
    }

    /** 在指定世界坐标播放一次爆炸。 */
    public play(position: Readonly<{ x: number; y: number; z: number }>): void {
        if (!this.prefab || this.activeCount >= EXPLOSION_CONFIG.maxActive) {
            return;
        }

        const node = this.pool.get() || instantiate(this.prefab);
        node.parent = this.node;
        node.active = true;
        node.setPosition(position.x, position.y, position.z);

        const particle = node.getComponent(ParticleSystem);
        let recycleDelay = 1.2;
        if (particle) {
            particle.stop();
            particle.clear();
            particle.play();
            recycleDelay = particle.duration + particle.startLifetime.constant + 0.15;
        }

        this.activeCount += 1;
        this.scheduleOnce(() => {
            if (particle) {
                particle.stop();
                particle.clear();
            }
            node.active = false;
            node.removeFromParent();
            this.pool.put(node);
            this.activeCount = Math.max(0, this.activeCount - 1);
        }, recycleDelay);
    }

    protected onDestroy(): void {
        this.pool.clear();
    }
}
