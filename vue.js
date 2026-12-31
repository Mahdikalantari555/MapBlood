// MapBlood Vue wrapper — optional entry point (`mapblood/vue`).
// Works with Vue 3; no hard dependency: pass your Vue in, or use the
// default loader in a bundler that resolves `vue`.
//
//   import { createMapBloodComponent } from 'mapblood/vue';
//   const MapBloodMap = createMapBloodComponent(Vue);
//   <MapBloodMap core-url="./core.wasm" :center="[51.39, 35.69]" :zoom="10"
//     locale="fa" @ready="onMap" style="height:480px" />
//
// Props: coreUrl (required), center, zoom, tileUrl, attribution,
// locale, dir, ariaLabel, minZoom, maxZoom.
// Emits: ready(map), move(detail), click(detail), error(error).
import { MapBlood, loadCore } from './mapblood.js';

export function createMapBloodComponent(Vue, deps = {}) {
  const MapClass = deps.MapBlood || MapBlood;
  const load = deps.loadCore || loadCore;
  const component = {
    name: 'MapBloodMap',
    props: {
      coreUrl: { type: String, required: true },
      center: { type: Array, default: undefined },
      zoom: { type: Number, default: undefined },
      tileUrl: { type: String, default: undefined },
      attribution: { type: String, default: undefined },
      locale: { type: String, default: undefined },
      dir: { type: String, default: undefined },
      ariaLabel: { type: String, default: undefined },
      minZoom: { type: Number, default: undefined },
      maxZoom: { type: Number, default: undefined }
    },
    emits: ['ready', 'move', 'click', 'error'],
    data: () => ({ map: null }),
    watch: {
      center(next) {
        if (this.map && next) this.map.setView(next, this.zoom ?? this.map.zoom);
      },
      zoom(next) {
        if (this.map && next !== undefined) this.map.setZoom(next);
      }
    },
    async mounted() {
      try {
        const core = await load(this.coreUrl);
        if (!this.$refs.canvas) return; // unmounted while loading
        this.map = new MapClass(this.$refs.canvas, core, {
          center: this.center, zoom: this.zoom, tileUrl: this.tileUrl,
          attribution: this.attribution, locale: this.locale, dir: this.dir,
          ariaLabel: this.ariaLabel, minZoom: this.minZoom, maxZoom: this.maxZoom
        });
        this.map.on('move', detail => this.$emit('move', detail));
        this.map.on('click', detail => this.$emit('click', detail));
        this.$emit('ready', this.map);
      } catch (error) {
        this.$emit('error', error);
      }
    },
    beforeUnmount() {
      this.map?.destroy();
      this.map = null;
    },
    render() {
      return Vue.h('canvas', {
        ref: 'canvas',
        role: 'application',
        'aria-label': this.ariaLabel || 'MapBlood map',
        style: { width: '100%', height: '100%', display: 'block' }
      });
    }
  };
  return Vue.defineComponent ? Vue.defineComponent(component) : component;
}

let cached = null;
// Default component for bundlers: lazily resolves `vue`.
export async function loadMapBloodVueComponent() {
  if (!cached) {
    const Vue = await import('vue');
    cached = createMapBloodComponent(Vue);
  }
  return cached;
}
