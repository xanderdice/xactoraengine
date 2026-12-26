// Single application entry point. Existing engine.js stays acyclic for internal consumers.
export * from './engine.js';
export {ASSET_LIMIT,LEGACY_ASSET_LIMIT,assetIdValid} from './assets/asset-input.js';
export {ENVIRONMENT_FACES,environmentCubeDocument,isEnvironmentFaceAsset,isEnvironmentVideoAsset} from './assets/environment-document.js';
export {rasterDimensions} from './assets/glb.js';
export {createAuthoredMaterial,isMaterialAsset,materialDocument,materialFieldMax,materialFieldSchema,materialSnapshot,materialTextureSlots,mergeMaterialDocument,newMaterialDocument,sameMaterialMaps,textureMime} from './assets/material-document.js';
export {openProjectGame} from './assets/project-game.js';
export {assetBytes,hudImage} from './assets/project-resources.js';
export {runtimeFieldValid,runtimeFieldValue,runtimeSettingsSchema,applyPresentationQuality} from './assets/project-settings.js';
export {readTextureBytes} from './assets/texture-transfer.js';
export {AudioClipCommands,isAudioAsset} from './audio/audio.js';
export {cameraControllerDefaults,cameraViewTarget,defaultFollowOffset,flyAxes,flyDelta,viewAngles} from './core/camera.js';
export {Clock} from './core/clock.js';
export {CooperativeWork} from './core/cooperative-work.js';
export {gameHUD,hudActions,hudAnchors,hudTypes,mountGameHUD} from './core/game-ui.js';
export {SimulationInput,touchLayout} from './core/input.js';
export {compose,multiply,parentLocalDelta,worldBounds,fromEuler,quatToEuler,rotateVectorQuat,multiplyQuat,cross3,dot,normalize,add3,sub3} from './core/math.js';
export {audioDocuments,referencedAssets,renderDocuments,sceneCount,scriptDocuments} from './core/scene-references.js';
export {validateSceneSettingsAssets} from './core/scene-settings.js';
export {isPrefabAsset,prefabDocument,migrateEffectComponents} from './core/scene.js';
export {scriptBindings,validateScriptBindings,registerModuleScripts} from './core/scripts.js';
export {Transform,World} from './core/world.js';
export {toLinear,toSRGB} from './gpu/textures.js';
export {Physics,physicsComponentError} from './physics/physics.js';
export {adaptiveTargetFPS} from './renderer/adaptive-quality.js';
export {projectPoint,projectSegment} from './renderer/gizmos.js';

export {vfxSettings,vfxPresetNames,vfxDefaultPreset} from './renderer/particle-settings.js';

export {volumeEffectSettings,volumePresetNames,volumeDefaultPreset,volumeQualityPresets} from './renderer/volume-settings.js';

export {decodeGaussianPLY,gaussianPLYHeader,isGaussianSplatAsset,isStreamedSplatAsset,encodeGaussianStream,openGaussianStream,SPLAT_BYTES} from './assets/gaussian-splat.js';
export {gaussianSplatSettings,gaussianSplatPresets,splatModelMatrix,splatSourceAxes,defaultSplatAxes} from './renderer/gaussian-splat-settings.js';
export {splatDocuments} from './core/scene-references.js';
