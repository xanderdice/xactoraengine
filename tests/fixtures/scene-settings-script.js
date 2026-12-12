import {Script} from '../../src/core/scripts.js';
export const asset='asset-00000000-0000-0000-0000-000000000a02';
export function registerSimulationScripts(registry){
    class EnvironmentChange extends Script{
        onUpdate(){if(this.changed)return;this.changed=true;const settings=this.engine.scenes.settings;settings.environment.lighting.mode='none';settings.physics.gravity=[0,-4,0];this.engine.scenes.configureSettings(settings);}
    }
    registry.register(asset,EnvironmentChange);
}
