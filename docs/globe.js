// Optional 3D globe and gridded DEM renderer. Loaded only on demand.
const VS='attribute vec3 p;attribute vec3 c;attribute vec2 uv;uniform mat4 m;varying vec3 v;varying vec2 texCoord;void main(){gl_Position=m*vec4(p,1.);v=c;texCoord=uv;}';
const FS='precision mediump float;varying vec3 v;varying vec2 texCoord;uniform sampler2D imageTexture;uniform float useTexture;void main(){gl_FragColor=mix(vec4(v,1.),texture2D(imageTexture,texCoord),useTexture);}';
function shader(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
function mat(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;}
function projection(f,aspect,n,z){const q=1/Math.tan(f/2),d=1/(n-z);return new Float32Array([q/aspect,0,0,0,0,q,0,0,0,0,(z+n)*d,-1,0,0,2*z*n*d,0]);}
function rotate(y,p){const cy=Math.cos(y),sy=Math.sin(y),cx=Math.cos(p),sx=Math.sin(p);return new Float32Array([cy,0,-sy,0,sy*sx,cx,cy*sx,0,sy*cx,-sx,cy*cx,0,0,0,0,1]);}
function makeSphere(){
 const p=[],c=[],uv=[],i=[],nx=64,ny=32;
 for(let y=0;y<=ny;y++)for(let x=0;x<=nx;x++){const lo=x/nx*2*Math.PI-Math.PI,la=Math.PI/2-y/ny*Math.PI,k=Math.cos(la);p.push(k*Math.sin(lo),Math.sin(la),k*Math.cos(lo));uv.push(x/nx,y/ny);const land=Math.sin(lo*2.7+Math.sin(la*4))*Math.cos(la*2.1)>.32;c.push(...(land?[.19,.42,.31]:[.08,.25,.43]));if(x<nx&&y<ny){const a=y*(nx+1)+x,b=a+nx+1;i.push(a,b,a+1,b,b+1,a+1);}}
 return {p:new Float32Array(p),c:new Float32Array(c),uv:new Float32Array(uv),i:new Uint16Array(i)};
}

// Build terrain vertex/colour buffers + 4 LOD index buffers from an
// elevation grid. Preallocated typed arrays and row-hoisted trig;
// measured faster than a WASM version once copy-in/out is counted
// (docs/BENCHMARK.md), so this stays in JS. Exported for tests/bench.
export function buildTerrainMesh({ values, valid, width, height, bounds, min, max,
    observedMin, mode, elevationScale, hillshade, azimuth = 315, altitude = 45 }) {
  const [w, s, e, n] = bounds;
  const az = azimuth * Math.PI / 180, alt = altitude * Math.PI / 180;
  const sinAlt = Math.sin(alt), cosAlt = Math.cos(alt);
  const deltaLon = (e - w) * Math.PI / 180 / (width - 1);
  const deltaLat = (n - s) * Math.PI / 180 / (height - 1);
  const dy = Math.max(1, 6371008.8 * Math.abs(deltaLat));
  const p = new Float32Array(width * height * 3);
  const c = new Float32Array(width * height * 3);
  const elevation = (x, y, center) => {
    const q = Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x));
    return valid && !valid[q] ? center : values[q];
  };
  for (let y = 0; y < height; y++) {
    const lat = n - (n - s) * y / (height - 1), la = lat * Math.PI / 180;
    const k = Math.cos(la), sinLa = Math.sin(la);
    const dx = Math.max(1, 6371008.8 * Math.max(0.000001, Math.abs(k)) * Math.abs(deltaLon));
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x, v = values[idx];
      const lon = w + (e - w) * x / (width - 1), lo = lon * Math.PI / 180;
      const t = max === min ? 0 : (v - min) / (max - min);
      let shade = 1;
      if (hillshade) {
        const dzdx = (elevation(x + 1, y, v) - elevation(x - 1, y, v)) / (2 * dx);
        const dzdy = (elevation(x, y - 1, v) - elevation(x, y + 1, v)) / (2 * dy);
        const slope = Math.atan(Math.hypot(dzdx, dzdy));
        const aspect = Math.atan2(dzdy, -dzdx);
        const illum = sinAlt * Math.cos(slope) + cosAlt * Math.sin(slope) * Math.cos(az - aspect);
        shade = 0.25 + 0.75 * Math.max(0, illum);
      }
      if (mode === 'planar') {
        p[idx * 3] = -1 + 2 * x / (width - 1);
        p[idx * 3 + 1] = 1 - 2 * y / (height - 1);
        p[idx * 3 + 2] = (max === min ? 0 : (v - observedMin) / (max - min)) * elevationScale;
      } else {
        const r = 1.001 + (v - observedMin) * elevationScale;
        p[idx * 3] = r * k * Math.sin(lo);
        p[idx * 3 + 1] = r * sinLa;
        p[idx * 3 + 2] = r * k * Math.cos(lo);
      }
      c[idx * 3] = (0.18 + 0.68 * t) * shade;
      c[idx * 3 + 1] = (0.34 + 0.42 * (1 - t)) * shade;
      c[idx * 3 + 2] = (0.16 + 0.12 * (1 - t)) * shade;
    }
  }
  const lods = [];
  for (const step of [1, 2, 4, 8]) {
    const cols = Math.ceil((width - 1) / step), rows = Math.ceil((height - 1) / step);
    const indices = valid ? [] : new Uint16Array(cols * rows * 6);
    let o = 0;
    for (let y = 0; y < height - 1; y += step) for (let x = 0; x < width - 1; x += step) {
      const x2 = Math.min(width - 1, x + step), y2 = Math.min(height - 1, y + step);
      if (valid) {
        let cellValid = true;
        for (let yy = y; yy <= y2 && cellValid; yy++)
          for (let xx = x; xx <= x2; xx++)
            if (!valid[yy * width + xx]) { cellValid = false; break; }
        if (!cellValid) continue;
      }
      const a = y * width + x, b = y2 * width + x, cc = y * width + x2, d = y2 * width + x2;
      if (valid) indices.push(a, b, cc, b, d, cc);
      else { indices[o++] = a; indices[o++] = b; indices[o++] = cc; indices[o++] = b; indices[o++] = d; indices[o++] = cc; }
    }
    lods.push(valid ? new Uint16Array(indices) : indices);
  }
  return { p, c, lods, renderedCells: lods[0].length / 6 };
}

export class GlobeView{
 constructor(canvas,options={}){
  if(!canvas||typeof canvas.getContext!=='function')throw TypeError('GlobeView requires a canvas');
  this.canvas=canvas;this.mode=options.mode??'globe';if(!['globe','planar'].includes(this.mode))throw TypeError('3D mode must be globe or planar');this.yaw=options.yaw??.5;this.pitch=options.pitch??(this.mode==='planar'?.65:.25);this.distance=options.distance??3.2;this.elevationScaleExplicit=options.elevationScale!==undefined;this.elevationScale=options.elevationScale??(this.mode==='planar'?.18:.00002);this.disposed=false;
  if(![this.yaw,this.pitch,this.distance,this.elevationScale].every(Number.isFinite)||this.distance<=0||this.elevationScale<0)throw TypeError('Invalid globe camera or elevation scale');
  const g=canvas.getContext('webgl',{antialias:true,alpha:false});if(!g)throw Error('WebGL is unavailable for 3D globe');this.gl=g;
  this.program=g.createProgram();g.attachShader(this.program,shader(g,g.VERTEX_SHADER,VS));g.attachShader(this.program,shader(g,g.FRAGMENT_SHADER,FS));g.linkProgram(this.program);if(!g.getProgramParameter(this.program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(this.program));
  this.m=g.getUniformLocation(this.program,'m');this.pl=g.getAttribLocation(this.program,'p');this.cl=g.getAttribLocation(this.program,'c');this.ul=g.getAttribLocation(this.program,'uv');this.texLoc=g.getUniformLocation(this.program,'imageTexture');this.useTextureLoc=g.getUniformLocation(this.program,'useTexture');this.texture=null;this.sphere=this.upload(makeSphere());this.terrain=null;this.drag=null;
  this.down=e=>{this.drag=[e.clientX,e.clientY];canvas.setPointerCapture?.(e.pointerId);};this.move=e=>{if(!this.drag)return;this.yaw+=(e.clientX-this.drag[0])*.008;this.pitch=Math.max(-1.45,Math.min(1.45,this.pitch+(e.clientY-this.drag[1])*.008));this.drag=[e.clientX,e.clientY];this.render();};this.up=()=>this.drag=null;this.wheel=e=>{e.preventDefault();this.distance=Math.max(1.7,Math.min(8,this.distance*Math.exp(e.deltaY*.001)));this.render();};
  canvas.addEventListener('pointerdown',this.down);canvas.addEventListener('pointermove',this.move);canvas.addEventListener('pointerup',this.up);canvas.addEventListener('pointercancel',this.up);canvas.addEventListener('wheel',this.wheel,{passive:false});
  this.observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>this.render()):null;this.observer?.observe(canvas);this.render();
 }
 upload(mesh){const g=this.gl,b={};for(const [key,target,data] of [['p',g.ARRAY_BUFFER,mesh.p],['c',g.ARRAY_BUFFER,mesh.c],...(mesh.uv?[['uv',g.ARRAY_BUFFER,mesh.uv]]:[]),...(mesh.i?[['i',g.ELEMENT_ARRAY_BUFFER,mesh.i]]:[])]){b[key]=g.createBuffer();g.bindBuffer(target,b[key]);g.bufferData(target,data,g.STATIC_DRAW);}b.lods=(mesh.lods??(mesh.i?[mesh.i]:[])).map(data=>{const buffer=g.createBuffer();g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,buffer);g.bufferData(g.ELEMENT_ARRAY_BUFFER,data,g.STATIC_DRAW);return {buffer,count:data.length};});b.count=b.lods[0]?.count??0;return b;}
 setElevationGrid(grid){this.lastGrid=grid;
  if(!grid||!Number.isInteger(grid.width)||!Number.isInteger(grid.height)||grid.width<2||grid.height<2||!grid.values||grid.values.length!==grid.width*grid.height)throw TypeError('Elevation grid requires width/height >= 2 and width*height values');
  const bounds=grid.bounds??[-180,-90,180,90];if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[0]>=bounds[2]||bounds[1]>=bounds[3]||bounds[0]<-180||bounds[2]>180||bounds[1]<-90||bounds[3]>90)throw TypeError('Invalid elevation bounds');
  if(grid.width*grid.height>65536)throw RangeError('Elevation grid is limited to 65,536 vertices per mesh');
  const values=Array.from(grid.values,Number);if(values.some(v=>!Number.isFinite(v)))throw TypeError('Elevation values must be finite');
  const valid=grid.valid===undefined?null:Array.from(grid.valid,Boolean);if(valid&&valid.length!==values.length)throw TypeError('Elevation validity mask must match the grid size');
  let observedMin=Infinity,observedMax=-Infinity;for(const v of values){if(v<observedMin)observedMin=v;if(v>observedMax)observedMax=v;}
  const min=grid.min??observedMin,max=grid.max??observedMax;if(!Number.isFinite(min)||!Number.isFinite(max)||min>observedMin||max<observedMax||min>max)throw TypeError('Elevation display range must contain all grid values');
  const hillshade=grid.hillshade===true,azimuth=(grid.lightAzimuth??315),altitude=(grid.lightAltitude??45);
  if(!Number.isFinite(azimuth)||azimuth<0||azimuth>360||!Number.isFinite(altitude)||altitude<0||altitude>90)throw TypeError('Hillshade azimuth must be 0–360 and altitude 0–90 degrees');
  const {p,c,lods,renderedCells}=buildTerrainMesh({values,valid,width:grid.width,height:grid.height,bounds,min,max,observedMin,mode:this.mode,elevationScale:this.elevationScale,hillshade,azimuth,altitude});
  if(this.terrain)for(const k of ['p','c','uv','i'])if(this.terrain[k])this.gl.deleteBuffer(this.terrain[k]);for(const level of this.terrain?.lods??[])this.gl.deleteBuffer(level.buffer);
  this.terrain=this.upload({p,c,lods});this.terrainMetadata={mode:this.mode,width:grid.width,height:grid.height,bounds:[...bounds],min,max,renderedCells,validVertices:valid?valid.filter(Boolean).length:values.length,hillshade,lodLevels:lods.map((level,index)=>({step:[1,2,4,8][index],triangles:level.length/3}))};this.render();return this.terrainMetadata;
 }
 async loadCOGDEM(options={}){
  const url=options.url,band=options.band??0,maxSize=options.maxSize??256;
  if(typeof url!=='string'||!url)throw TypeError('COG DEM url is required');
  if(!Number.isInteger(band)||band<0)throw TypeError('COG DEM band must be a non-negative integer');
  if(!Number.isInteger(maxSize)||maxSize<2||maxSize>256)throw RangeError('COG DEM maxSize must be an integer from 2 to 256');
  const scale=options.scale??1,offset=options.offset??0;if(!Number.isFinite(scale)||scale===0||!Number.isFinite(offset))throw TypeError('COG DEM scale must be finite and non-zero; offset must be finite');
  if(options.nodata!==undefined&&options.nodata!==null&&!Number.isFinite(options.nodata))throw TypeError('COG DEM NoData must be numeric or null');
  const {fromUrl}=await import('geotiff'),tiff=await fromUrl(url),image=await tiff.getImage();
  const keys=image.getGeoKeys()||{};
  if(keys.GeographicTypeGeoKey!==4326)throw Error('3D COG DEM currently requires EPSG:4326; projected DEM reprojection is pending');
  const [west,south,east,north]=image.getBoundingBox(),width=image.getWidth(),height=image.getHeight();
  if(!(west<east&&south<north)||width<2||height<2)throw Error('COG DEM has invalid geographic bounds or dimensions');
  if(options.expectedBounds!==undefined){const expected=options.expectedBounds;if(!Array.isArray(expected)||expected.length!==4||!expected.every(Number.isFinite))throw TypeError('Expected COG bounds must contain four finite coordinates');const tolerance=Math.max((east-west)/Math.max(1,width-1),(north-south)/Math.max(1,height-1))*1.5;if(expected.some((value,index)=>Math.abs(value-[west,south,east,north][index])>tolerance))throw Error('Capillary terrain grid bounds do not match the COG asset bounds');}
  const samples=image.getSamplesPerPixel?.()??1;if(band>=samples)throw RangeError('COG DEM band is outside the available sample range');
  const factor=Math.min(1,maxSize/Math.max(width,height)),outWidth=Math.max(2,Math.round(width*factor)),outHeight=Math.max(2,Math.round(height*factor));
  const raster=await image.readRasters({samples:[band],width:outWidth,height:outHeight,interleave:true});
  const nodataRaw=options.nodata!==undefined?options.nodata:image.getGDALNoData?.(),nodata=nodataRaw===null||nodataRaw===undefined?null:Number(nodataRaw);
  const values=Array.from(raster,Number),valid=new Array(values.length).fill(true);let min=Infinity,max=-Infinity;
  for(let i=0;i<values.length;i++){const raw=values[i];if(!Number.isFinite(raw)||(nodata!==null&&raw===nodata)){valid[i]=false;values[i]=NaN;continue;}const v=raw*scale+offset;if(!Number.isFinite(v))throw RangeError('COG DEM scale/offset produced a non-finite elevation');values[i]=v;if(v<min)min=v;if(v>max)max=v;}
  if(min===Infinity)throw Error('COG DEM contains no valid elevation samples');
  for(let i=0;i<values.length;i++)if(!valid[i])values[i]=min;
  const terrain=this.setElevationGrid({width:outWidth,height:outHeight,values,valid,bounds:[west,south,east,north],min,max,hillshade:options.hillshade??true,lightAzimuth:options.lightAzimuth,lightAltitude:options.lightAltitude});
  return {...terrain,sourceWidth:width,sourceHeight:height,previewWidth:outWidth,previewHeight:outHeight,band,crs:'EPSG:4326',nodataMasked:valid.some(v=>!v),scale,offset,verticalUnits:options.verticalUnits??null,verticalDatum:options.verticalDatum??null};
 }
 async loadCapillaryTerrain(manifest,options={}){
  if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))throw TypeError('Capillary terrain manifest must be a JSON object');
  if(manifest.type!=='CapillaryTerrain'||manifest.schemaVersion!=='1.0.0')throw Error('Unsupported CapillaryTerrain manifest type or schemaVersion');
  const {asset,grid,elevation,provenance}=manifest;
  if(!asset||typeof asset.href!=='string'||!asset.href.trim()||asset.role!=='elevation'||typeof asset.mediaType!=='string'||!asset.mediaType.toLowerCase().includes('image/tiff'))throw TypeError('Capillary terrain asset must provide href, GeoTIFF mediaType and elevation role');
  if(!grid||grid.crs!=='EPSG:4326'||!Array.isArray(grid.bounds)||grid.bounds.length!==4||!grid.bounds.every(Number.isFinite)||grid.bounds[0]>=grid.bounds[2]||grid.bounds[1]>=grid.bounds[3]||grid.bounds[0]<-180||grid.bounds[2]>180||grid.bounds[1]<-90||grid.bounds[3]>90)throw TypeError('Capillary terrain grid requires valid EPSG:4326 bounds');
  if(!elevation||typeof elevation.units!=='string'||!elevation.units.trim()||typeof elevation.verticalDatum!=='string'||!elevation.verticalDatum.trim())throw TypeError('Capillary terrain must declare elevation units and vertical datum');
  if(elevation.nodata!==undefined&&elevation.nodata!==null&&!Number.isFinite(elevation.nodata))throw TypeError('Capillary terrain NoData must be numeric or null');
  if(elevation.scale!==undefined&&(!Number.isFinite(elevation.scale)||elevation.scale===0))throw TypeError('Capillary terrain scale must be finite and non-zero');
  if(elevation.offset!==undefined&&!Number.isFinite(elevation.offset))throw TypeError('Capillary terrain offset must be finite');
  if(!provenance||typeof provenance.producer!=='string'||!provenance.producer.trim()||typeof provenance.operation!=='string'||!provenance.operation.trim())throw TypeError('Capillary terrain provenance requires producer and operation');
  const {baseUrl,...renderOptions}=options;let url;try{url=new URL(asset.href,baseUrl).href;}catch{throw TypeError('Capillary terrain asset href must be absolute or resolved with options.baseUrl');}
  const metadata=await this.loadCOGDEM({...renderOptions,url,nodata:elevation.nodata,scale:elevation.scale??1,offset:elevation.offset??0,verticalUnits:elevation.units,verticalDatum:elevation.verticalDatum,expectedBounds:grid.bounds});
  return {...metadata,manifestType:manifest.type,schemaVersion:manifest.schemaVersion,assetRole:asset.role,provenance:{...provenance}};
 }
 async loadTexture(url){
  if(typeof url!=='string'||!url)throw TypeError('Globe texture URL is required');
  if(typeof Image==='undefined')throw Error('Image loading is unavailable in this environment');
  const image=await new Promise((resolve,reject)=>{const img=new Image();img.crossOrigin='anonymous';img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Globe texture could not be loaded; check the URL and CORS policy'));img.src=url;});
  if(this.disposed)throw Error('Globe view has been disposed');
  if(!image.naturalWidth||!image.naturalHeight||Math.abs(image.naturalWidth/image.naturalHeight-2)>.02)throw Error('Globe texture must be equirectangular with a 2:1 aspect ratio');
  const g=this.gl,texture=g.createTexture();g.bindTexture(g.TEXTURE_2D,texture);g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,true);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,image);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
  if(this.texture)g.deleteTexture(this.texture);this.texture=texture;this.render();return {width:image.naturalWidth,height:image.naturalHeight,url};
 }
 clearTexture(){if(this.texture){this.gl.deleteTexture(this.texture);this.texture=null;this.render();}}
 setMode(mode){if(!['globe','planar'].includes(mode))throw TypeError('3D mode must be globe or planar');const changed=mode!==this.mode;this.mode=mode;this.pitch=mode==='planar'?.65:.25;if(changed&&this.terrain&&this.lastGrid){if(!this.elevationScaleExplicit)this.elevationScale=mode==='planar'?.18:.00002;this.setElevationGrid(this.lastGrid);}else this.render();return this.mode;}
 render(){
  if(this.disposed)return;const g=this.gl,d=Math.min(globalThis.devicePixelRatio||1,2),w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);this.canvas.width=Math.round(w*d);this.canvas.height=Math.round(h*d);g.viewport(0,0,this.canvas.width,this.canvas.height);g.enable(g.DEPTH_TEST);g.clearColor(.035,.055,.085,1);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
  const v=rotate(this.yaw,this.pitch);v[14]=-this.distance;g.useProgram(this.program);g.uniformMatrix4fv(this.m,false,mat(projection(Math.PI/4,this.canvas.width/this.canvas.height,.1,30),v));
  g.uniform1i(this.texLoc,0);const draw=(b,textured,lod=0)=>{g.bindBuffer(g.ARRAY_BUFFER,b.p);g.enableVertexAttribArray(this.pl);g.vertexAttribPointer(this.pl,3,g.FLOAT,false,0,0);g.bindBuffer(g.ARRAY_BUFFER,b.c);g.enableVertexAttribArray(this.cl);g.vertexAttribPointer(this.cl,3,g.FLOAT,false,0,0);if(b.uv){g.bindBuffer(g.ARRAY_BUFFER,b.uv);g.enableVertexAttribArray(this.ul);g.vertexAttribPointer(this.ul,2,g.FLOAT,false,0,0);}else{g.disableVertexAttribArray(this.ul);g.vertexAttrib2f(this.ul,0,0);}g.uniform1f(this.useTextureLoc,textured&&this.texture?1:0);if(textured&&this.texture){g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.texture);}const level=b.lods?.[Math.min(lod,(b.lods?.length??1)-1)];g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,level?.buffer??b.i);g.drawElements(g.TRIANGLES,level?.count??b.count,g.UNSIGNED_SHORT,0);};if(this.mode==='globe')draw(this.sphere,true);if(this.terrain){const lod=this.distance>6?3:this.distance>4.5?2:this.distance>3.5?1:0;draw(this.terrain,false,lod);}
 }
 dispose(){if(this.disposed)return;this.disposed=true;const c=this.canvas,g=this.gl;c.removeEventListener('pointerdown',this.down);c.removeEventListener('pointermove',this.move);c.removeEventListener('pointerup',this.up);c.removeEventListener('pointercancel',this.up);c.removeEventListener('wheel',this.wheel);this.observer?.disconnect();for(const b of [this.sphere,this.terrain])if(b){for(const k of ['p','c','uv','i'])if(b[k])g.deleteBuffer(b[k]);for(const level of b.lods??[])g.deleteBuffer(level.buffer);}if(this.texture)g.deleteTexture(this.texture);g.deleteProgram(this.program);}
}
