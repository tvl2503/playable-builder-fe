import { path, existsSync, readBytes } from "./vfs";
import JSZip from "jszip";
import { template } from "./templates";
import { BuildContext, ChannelConfig } from "./types";

function addMetaToMeta(html: string, meta: string): string {
  return meta ? html.replace("<style>", () => meta + "\n<style>") : html;
}
function addScriptToHead(html: string, script: string): string {
  if (!script) return html;
  return html.replace(
    "</head>",
    () => `<script type="text/javascript">\n${script}\n</script>\n</head>`,
  );
}
function addScriptToBody(html: string, script: string): string {
  if (!script) return html;
  return html.replace(
    "</body>",
    () => `<script type="text/javascript">\n${script}\n</script>\n</body>`,
  );
}
function getChannelScript(configName: string, fileName: string): string {
  return template(`channel/${configName}/${fileName}`);
}
function getCommonScript(channelName: string): string {
  return (
    `window.playable_builder_channel = "${channelName}";` +
    template("common.js")
  );
}

/**
 * Ép link cài đặt LUÔN là link của Game (All Games), không phải link game tự set trong Cocos — PHẢI chèn SAU
 * bodyScriptFile (channel script.js là nơi tạo `window.super_html = {download:...,game_ready:...}`; chèn trước sẽ
 * bị object đó ghi đè mất).
 *  - Gán google_play_url/appstore_url: fallback của super_get_url() (common.js) khi `download()` không kèm url.
 *  - Bọc `super_html.download`: super_get_url(e) ƯU TIÊN url game tự truyền vào `download(url)` (vd chuỗi set ở
 *    Inspector, nằm trong scene .json — patchStoreUrlsInResCache không chắc bắt được hết, nhất là khi JS đã
 *    obfuscate), nên bỏ qua tham số game truyền, luôn gọi download gốc với link của Game theo thiết bị (Android →
 *    google_play_url, còn lại → appstore_url, giống super_get_url). Game chưa có link cho nền tảng đó thì link
 *    là chuỗi rỗng `""` — KHÔNG dùng lại link game tự set, cũng không mượn link nền tảng kia.
 *    Channel nào tự mở store qua SDK riêng (dapi, FbPlayableAd...) vốn đã bỏ qua tham số này, không ảnh hưởng.
 * Quy ước `storeUrls`: `null` = không quản lý link (giữ nguyên hành vi game — vd bản single-html lúc upload); chuỗi
 * (kể cả `""`) = ép đúng giá trị đó. Chỉ exportBuild truyền chuỗi (link Game, thiếu thì `""`). Cả 2 đều null → rỗng.
 */
function getStoreUrlScript(storeUrls: BuildContext["storeUrls"]): string {
  const { androidUrl, iosUrl } = storeUrls;
  if (androidUrl === null && iosUrl === null) return "";
  const a = JSON.stringify(androidUrl ?? "");
  const i = JSON.stringify(iosUrl ?? "");
  return (
    `window.super_html=window.super_html||{};` +
    `window.super_html.google_play_url=${a};window.super_html.appstore_url=${i};` +
    `(function(h){var d=h.download;if(typeof d!=="function"||d.__pbStoreUrl)return;` +
    `var f=function(){var u=navigator.userAgent||navigator.vendor||"";` +
    `return d.call(h,/android/i.test(u)?${a}:${i})};f.__pbStoreUrl=1;h.download=f})(window.super_html);`
  );
}

/**
 * Defines the globals every @playgroundField/@playgroundAsset-wrapped class
 * calls into (see playgroundFields.ts's makePlaygroundFieldsConfigurable):
 *   - __pgVal(group,prop,default) — used inside a property's compiled
 *     `initializer()`, the class-level default.
 *   - __pgValColor(group,prop,ColorCtor,r,g,b,a) — same slot as __pgVal but for
 *     a @playgroundField typed "color" (see playgroundFields.ts's
 *     getColorLiteralLocation): its compiled default is `new Color(r,g,b,a)`,
 *     a constructor call, not a bare literal, so __pgVal's "return the 3rd arg
 *     verbatim" trick can't produce a real Color instance from a stored
 *     override (a plain "#rrggbb" string in window.__playgroundConfig).
 *     ColorCtor is the property's *own* already-imported Color class,
 *     forwarded from the call site (that file's local import alias, spliced
 *     in as source text — see makePlaygroundFieldsConfigurable) rather than
 *     assumed reachable off some global, since unlike __pgApplyAsset below
 *     there's no async/asset-loading reason to need one.
 *   - __pgApply(instance,[[group,prop],...]) — injected as the first
 *     statement of a class's onLoad()/start(), applying any present
 *     @playgroundField override directly onto the instance. This is what
 *     makes an override win even for fields the scene/prefab data explicitly
 *     serializes its own value for (which would otherwise silently overwrite
 *     __pgVal's result between construction and onLoad/start) — same "edit
 *     the field, then press Run" semantics as the Unity inspector. It only
 *     runs once, as the starting value, so normal in-game mutations
 *     afterward (e.g. a countdown decrementing the field every second)
 *     proceed unaffected.
 *   - __pgApplyColor(instance,group,prop,ColorCtor) — same injection point as __pgApply, split out for the
 *     same reason __pgValColor is split from __pgVal: __pgApply's plain `inst[prop]=override` would assign
 *     the raw "#rrggbb" string onto the property instead of a real Color instance. ColorCtor forwarded the
 *     same way __pgValColor's is.
 *   - __pgValVec(group,prop,VecCtor,size,dx,dy,dz,dw) / __pgApplyVec(instance,group,prop,VecCtor,size) —
 *     same split/reasoning as __pgValColor/__pgApplyColor, for a "vecN" field (`new Vec2/Vec3/Vec4(...)`
 *     default). The stored override is a plain {x,y[,z][,w]} object (no string-parsing step needed, unlike
 *     color's "#rrggbb"); `size` (2/3/4) says how many of x/y/z/w are real for this particular field.
 *   - __pgApplyAsset(instance,group,prop,kind) — same injection point as
 *     __pgApply, but for @playgroundAsset (image/audio) properties: those
 *     have no literal default to wrap (always `initializer(){return null}` —
 *     Cocos resolves the real asset via a UUID reference, virtually always
 *     scene/prefab-assigned in practice), so there's nothing for __pgVal to
 *     do for them at all — this is their *only* override mechanism.
 *     spriteFrame: building the replacement texture from the data URL is
 *     async (image decode), but that's fine — a sprite's texture is
 *     re-sampled every render frame, so applying it a few frames into a
 *     class's lifetime instead of exactly at onLoad() is not observable.
 *     Mutates the SpriteFrame object already assigned to the property *in
 *     place* rather than replacing it — anything that already grabbed a
 *     reference to it (e.g. a SpriteRenderer this was copied into during
 *     onLoad) needs to see the change on that same object.
 *     audioClip: unlike spriteFrame, this CANNOT be async — plenty of games
 *     read+play the clip immediately (e.g. autoplay BGM in some *other*
 *     component's onLoad()/start(), gated by "not already playing"), which
 *     races an async fetch and reliably wins it, since a network round-trip
 *     is always slower than the next synchronous line of game code. Losing
 *     that race means the ORIGINAL clip starts playing and the override is
 *     never heard, because nothing re-triggers playback once "already
 *     playing" is true. So this reads the bytes via a *synchronous*
 *     XMLHttpRequest instead of fetch() — slower (blocks the main thread for
 *     the download) but guarantees `inst[prop]` already holds the new clip
 *     before this injected call (the first statement of onLoad()) returns,
 *     i.e. before any sibling component's onLoad()/start() in the same pass
 *     can read it. Duration is still probed asynchronously afterward (a
 *     plain <audio> element, not a second AudioContext — spinning one up
 *     just to read a duration and closing it right after is a landmine on
 *     several mobile WebViews, see below) since it's cosmetic only, never
 *     required for playback, and fine to arrive a moment later. Replaces the
 *     property with a brand-new AudioClip constructed directly (bypassing
 *     cc.assetManager.loadRemote, which crashes on ad-hoc runtime URLs
 *     regardless of URL shape — see inline comment below) rather than
 *     mutating the existing one in place like spriteFrame does, because
 *     AudioSource.clip's setter only re-syncs its internal player when it
 *     sees a *new* clip reference.
 *   - __pgReportAll(instance,[[group,prop],...]) — injected as the very FIRST onLoad()/start() statement
 *     (before __pgApply*), reads each property straight off `instance` at that point (scene/prefab's own
 *     serialized value, or the compiled class default if the scene didn't serialize anything — never an
 *     override, since __pgApply* hasn't run yet) into `window.__pgResolved[group][prop]`, converting a
 *     Color/VecN instance already on the property to the same "#rrggbb" / {x,y,z?,w?} shape an override
 *     would use (duck-typed off the value's own r/g/b or x/y keys — no ctor needed, unlike __pgApplyColor/
 *     __pgApplyVec, since this only ever *reads*, never constructs). playable-tool polls this once the
 *     preview iframe boots to show "what the scene actually sets" as a field's default in the variant
 *     editor, instead of the compiled-in class declaration default (see PLAYGROUND_REPORT_FN in
 *     playgroundFields.ts for why those two can disagree).
 * A plain synchronous global-var assignment, so all three are always fully
 * defined before any game class — which only ever loads asynchronously,
 * after this script's synchronous body has already finished — can call into
 * them. Included in every channel unconditionally: with no
 * window.__playgroundConfig entries set, all three are no-ops (__pgVal falls
 * through to the field's own original default; __pgApply/__pgApplyAsset find
 * nothing to apply) until something actually injects a config (see
 * playable-tool/lib/playgroundConfig.ts).
 */
const PLAYGROUND_CONFIG_BOOTSTRAP =
  "window.__playgroundConfig=window.__playgroundConfig||{};" +
  "window.__pgAssetPromises=window.__pgAssetPromises||{};" +
  "function __pgVal(c,k,d){var o=window.__playgroundConfig[c];return o&&k in o?o[k]:d}" +
  "function __pgValColor(c,k,Ctor,r,g,b,a){" +
  "var o=window.__playgroundConfig[c],v=o&&k in o?o[k]:null;" +
  "if(typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v)){var n=parseInt(v.slice(1),16);return new Ctor((n>>16)&255,(n>>8)&255,n&255,255)}" +
  "return new Ctor(r,g,b,a)" +
  "}" +
  "function __pgApply(inst,fields){for(var i=0;i<fields.length;i++){var f=fields[i],o=window.__playgroundConfig[f[0]];if(o&&f[1] in o){var v=o[f[1]];inst[f[1]]=Array.isArray(v)?v.slice():v}}}" +
  // Field MẢNG: override là mảng JSON trong window.__playgroundConfig. __pgValArr (int/float/string/bool) trả bản
  // sao thay vì chính mảng trong config (mỗi instance 1 mảng riêng, game code push/splice không đụng config).
  // __pgValVecArr/__pgApplyVecArr (vec2/3/4) dựng từng phần tử thành instance Vec thật qua __pgVecArgs, y hệt
  // __pgValVec/__pgApplyVec — khác ở chỗ default `d` là nguyên mảng gốc trong source, trả thẳng khi không có override.
  "function __pgValArr(c,k,d){var o=window.__playgroundConfig[c],v=o&&k in o?o[k]:null;return Array.isArray(v)?v.slice():d}" +
  "function __pgVecArr(a,n,Ctor){var r=[];for(var i=0;i<a.length;i++){var x=__pgVecArgs(a[i],n,0,0,0,0);r.push(n===2?new Ctor(x[0],x[1]):n===3?new Ctor(x[0],x[1],x[2]):new Ctor(x[0],x[1],x[2],x[3]))}return r}" +
  "function __pgValVecArr(c,k,Ctor,n,d){var o=window.__playgroundConfig[c],v=o&&k in o?o[k]:null;return Array.isArray(v)?__pgVecArr(v,n,Ctor):d}" +
  "function __pgApplyVecArr(inst,group,prop,Ctor,n){var o=window.__playgroundConfig[group];if(!o||!(prop in o))return;var v=o[prop];if(Array.isArray(v))inst[prop]=__pgVecArr(v,n,Ctor)}" +
  "function __pgApplyColor(inst,group,prop,Ctor){" +
  "var o=window.__playgroundConfig[group];if(!o||!(prop in o))return;var v=o[prop];" +
  "if(typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v)){var n=parseInt(v.slice(1),16);inst[prop]=new Ctor((n>>16)&255,(n>>8)&255,n&255,255)}" +
  "}" +
  // __pgValVec/__pgApplyVec: same slot as __pgVal/__pgApply but for a "vecN" field (new Vec2/Vec3/Vec4(...)
  // default, not a bare literal — see playgroundFields.ts's getVecLiteralLocation). Override is stored as a
  // plain {x,y[,z][,w]} object in window.__playgroundConfig (not a parsed string like color's "#rrggbb"),
  // so this just picks each present component over the compiled-in default (d*) and builds a fresh Ctor
  // instance — same reasoning as __pgValColor/__pgApplyColor for why a bare __pgVal passthrough can't work
  // here (the stored override is never itself a Vec2/Vec3/Vec4 instance).
  "function __pgVecArgs(v,n,dx,dy,dz,dw){" +
  "var x=v&&typeof v.x==='number'?v.x:dx,y=v&&typeof v.y==='number'?v.y:dy;" +
  "if(n===2)return[x,y];" +
  "var z=v&&typeof v.z==='number'?v.z:dz;" +
  "if(n===3)return[x,y,z];" +
  "var w=v&&typeof v.w==='number'?v.w:dw;" +
  "return[x,y,z,w]" +
  "}" +
  "function __pgValVec(c,k,Ctor,n,dx,dy,dz,dw){" +
  "var o=window.__playgroundConfig[c],v=o&&k in o?o[k]:null;" +
  "var a=__pgVecArgs(v,n,dx,dy,dz,dw);" +
  "return n===2?new Ctor(a[0],a[1]):n===3?new Ctor(a[0],a[1],a[2]):new Ctor(a[0],a[1],a[2],a[3])" +
  "}" +
  "function __pgApplyVec(inst,group,prop,Ctor,n){" +
  "var o=window.__playgroundConfig[group];if(!o||!(prop in o))return;var v=o[prop];" +
  "if(!v||typeof v!=='object')return;" +
  "var a=__pgVecArgs(v,n,0,0,0,0);" +
  "inst[prop]=n===2?new Ctor(a[0],a[1]):n===3?new Ctor(a[0],a[1],a[2]):new Ctor(a[0],a[1],a[2],a[3])" +
  "}" +
  // __pgReportAll: báo lại "giá trị thực tế lúc khởi động" của mọi @playgroundField property (xem
  // PLAYGROUND_REPORT_FN ở playgroundFields.ts — injected làm statement ĐẦU TIÊN của onLoad()/start(),
  // trước mọi __pgApply*, nên inst[prop] ở đây luôn là giá trị do scene/prefab tự serialize (hoặc default
  // compiled-in nếu scene không serialize gì) — KHÔNG phải override, vì __pgApply* chưa kịp chạy. Không
  // cần biết field đó là color/vecN hay plain: chỉ cần soi hình dạng giá trị đã có sẵn trên instance
  // (object có r/g/b -> color, có x/y -> vecN) để quy đổi về đúng hình dạng override tương ứng
  // ("#rrggbb" / {x,y,z?,w?}) — không cần forward ctor nào cả, khác hẳn __pgApplyColor/__pgApplyVec.
  "function __pgColorToHex(c){" +
  "var n=(Math.max(0,Math.min(255,Math.round(c.r)))<<16)|(Math.max(0,Math.min(255,Math.round(c.g)))<<8)|Math.max(0,Math.min(255,Math.round(c.b)));" +
  "var s=n.toString(16);while(s.length<6)s='0'+s;return'#'+s" +
  "}" +
  // __pgReportItem: quy 1 giá trị về hình dạng override ("#rrggbb" / {x,y,z?,w?} / nguyên thuỷ); object lạ
  // (Node, Component...) trả undefined = không báo. Field mảng báo từng phần tử qua hàm này, và chỉ báo
  // khi MỌI phần tử đều quy đổi được (tránh mảng ref node bị lưu thành mảng null).
  "function __pgReportItem(v){" +
  "if(v&&typeof v==='object'){" +
  "if('r'in v&&'g'in v&&'b'in v)return __pgColorToHex(v);" +
  "if('x'in v&&'y'in v){var o={x:v.x,y:v.y};if('z'in v)o.z=v.z;if('w'in v)o.w=v.w;return o}" +
  "return undefined}" +
  "return v" +
  "}" +
  "function __pgReportAll(inst,fields){" +
  "var r=window.__pgResolved=window.__pgResolved||{};" +
  "for(var i=0;i<fields.length;i++){" +
  "var f=fields[i],g=f[0],p=f[1],v=inst[p];" +
  "r[g]=r[g]||{};" +
  "if(Array.isArray(v)){var a=v.map(__pgReportItem);if(a.indexOf(undefined)<0)r[g][p]=a}" +
  "else{var x=__pgReportItem(v);if(x!==undefined||!(v&&typeof v==='object'))r[g][p]=x}" +
  "}" +
  "}" +
  // __pgPrefetchAssets KHÔNG tự chạy ở đây — được gọi tường minh ngay sau khi window.__pgAssetKeys được
  // gán (xem computeSharedScripts/assembleChannel), tức là RẤT SỚM, trước cả khi bundle Cocos (vài MB,
  // phải tải+parse+chạy xong mới tới onLoad() của component nào) kịp khởi động. Đây là lý do
  // __pgApplyAsset (gọi lúc onLoad(), muộn hơn nhiều) không cần tự fetch nữa — chỉ cần ĐỢI đúng promise
  // đã khởi động từ trước, gần như chắc chắn đã resolve (hoặc sắp resolve) trước khi bất kỳ game code
  // nào (kể cả component khác tự phát nhạc ngay ở start()) kịp đọc tới field này. fetch() bất đồng bộ bắt
  // đầu CÀNG SỚM thắng cuộc đua — khác hẳn bắt đầu fetch đúng lúc onLoad() (quá muộn, dễ thua) hoặc ép
  // đồng bộ bằng XHR (bị trình duyệt chặn responseType, hoặc kỹ thuật đọc binary qua text charset cũ
  // không đáng tin cậy trên Chrome hiện đại — cả 2 đã thử và bỏ, xem PLAYGROUND_ASSET_PLAN.md).
  "function __pgPrefetchAssets(){" +
  "var keys=window.__pgAssetKeys||[];" +
  "for(var i=0;i<keys.length;i++){" +
  "(function(group,prop,kind){" +
  "var cfg=window.__playgroundConfig[group];if(!cfg||!(prop in cfg))return;" +
  "var dataUrl=cfg[prop],cacheKey=group+'::'+prop;" +
  "if(kind==='spriteFrame'){" +
  "window.__pgAssetPromises[cacheKey]=new Promise(function(resolve,reject){" +
  "var img=new Image();img.crossOrigin='anonymous';" +
  "img.onload=function(){resolve(img)};img.onerror=function(e){reject(e)};" +
  "img.src=dataUrl;" +
  "});" +
  "}" +
  "})(keys[i][0],keys[i][1],keys[i][2]);" +
  "}" +
  "}" +
  "function __pgApplyAsset(inst,group,prop,kind){" +
  "var o=window.__playgroundConfig[group];if(!o||!(prop in o))return;var dataUrl=o[prop];" +
  "var cacheKey=group+'::'+prop,pending=window.__pgAssetPromises[cacheKey];" +
  "if(kind==='spriteFrame'){" +
  // crossOrigin bắt buộc phải set TRƯỚC img.src — thiếu dòng này thì ảnh vẫn load/hiện bình thường
  // (thẻ <img> không cần CORS) nhưng WebGL sẽ throw SecurityError lúc texSubImage2D vì ảnh bị coi là
  // "tainted" (tải cross-origin mà không yêu cầu CORS) — chỉ xảy ra với dataUrl là URL thật (preview,
  // presigned R2/MinIO), data: URI lúc export không cross-origin nên không bị ảnh hưởng, set thừa cũng
  // vô hại. Bucket (R2) đã trả sẵn "Access-Control-Allow-Origin: *" nên set cờ này là đủ, không cần đổi
  // gì ở storage. Fallback (!pending) chỉ chạm tới artifact CŨ build trước khi có __pgPrefetchAssets
  // (chưa có window.__pgAssetKeys) — build mới luôn có sẵn pending từ __pgPrefetchAssets ở trên rồi.
  "if(!pending)pending=new Promise(function(resolve,reject){var img=new Image();img.crossOrigin='anonymous';img.onload=function(){resolve(img)};img.onerror=function(e){reject(e)};img.src=dataUrl;});" +
  "pending.then(function(img){" +
  "var cc=window.cc;if(!cc)return;" +
  "var imageAsset=new cc.ImageAsset(img),texture=new cc.Texture2D();texture.image=imageAsset;" +
  "var frame=inst[prop];" +
  "if(frame&&typeof frame==='object'&&'texture'in frame){" +
  "frame.texture=texture;" +
  "if(cc.Rect)frame.rect=new cc.Rect(0,0,img.naturalWidth,img.naturalHeight);" +
  "if(cc.Size)frame.originalSize=new cc.Size(img.naturalWidth,img.naturalHeight);" +
  "}else if(cc.SpriteFrame){" +
  "frame=new cc.SpriteFrame();frame.texture=texture;inst[prop]=frame;" +
  "}" +
  "}).catch(function(err){console.warn('[playgroundAsset] spriteFrame loi cho '+group+'.'+prop+':',err);});" +
  // audioClip: template cocos (34x.js/24x.js) thay XMLHttpRequest của engine bằng _XMLLocalRequest chỉ đọc được
  // key có sẵn trong window.__res (getRes) — URL lạ (presigned R2 / data: URI) làm nó throw ngầm, downloader
  // không bao giờ gọi callback (đã kiểm chứng trên preview thật). Nên: tự fetch bytes -> data URI, nhét vào
  // window.__res dưới 1 key giả, rồi để chính downloader+parser của engine tạo AudioClip thật từ key đó.
  // getRes() bỏ 1 ký tự tại window.oasjidx của mọi data URI (obfuscation lúc build) nên phải chèn đệm 1 ký tự
  // đúng vị trí đó. Bất đồng bộ: component khác đã phát clip gốc trước thì clip mới chỉ có tác dụng từ lần phát sau.
  "}else if(kind==='audioClip'){" +
  "var cc=window.cc;if(!cc||!cc.assetManager||!cc.assetManager.downloader||!cc.assetManager.parser){console.warn('[playgroundAsset] audioClip: engine chua san sang');return}" +
  "var key='pg_audio/'+group+'_'+prop+'.mp3',ext='.mp3';" +
  "fetch(dataUrl).then(function(r){return r.blob()}).then(function(b){return new Promise(function(res,rej){var fr=new FileReader();fr.onload=function(){res(fr.result)};fr.onerror=rej;fr.readAsDataURL(b)})}).then(function(uri){" +
  "var t=window.oasjidx||0;if(t&&uri.length>t)uri=uri.slice(0,t)+'x'+uri.slice(t);" +
  "window.__res=window.__res||{};window.__res[key]=uri;" +
  "cc.assetManager.downloader.download(key,key,ext,{},function(e1,file){" +
  "if(e1||!file){console.warn('[playgroundAsset] audioClip download loi cho '+group+'.'+prop+':',e1);return}" +
  // downloader chỉ trả {player,url,duration,type} thô; cc.assetManager.parser.parse KHÔNG bọc thành AudioClip
  // (trả lại nguyên object đó — gán vào AudioSource.clip làm tắt sound luôn, đã gặp). Tự bọc y hệt parser
  // nội bộ của engine (xem hàm tạo AudioClip trong engine: _nativeUrl/_nativeAsset/duration).
  "var clip=new cc.AudioClip();clip._nativeUrl=key;clip._nativeAsset=file;clip.duration=file.duration;" +
  "inst[prop]=clip" +
  "})" +
  "}).catch(function(err){console.warn('[playgroundAsset] audioClip loi cho '+group+'.'+prop+':',err)});" +
  "}else{" +
  "console.warn('[playgroundAsset] kind \"'+kind+'\" chua duoc ho tro o runtime - bo qua '+group+'.'+prop+'.');" +
  "}" +
  "}";

interface ChannelConfigJson {
  thumbnailName?: string;
}

/** Xem ChannelConfig.embedRawBundle — rawBundle.ts bóc lại đúng 2 marker này. */
export const RAW_BUNDLE_START = "<!--PB_BUNDLE_START-->";
export const RAW_BUNDLE_END = "<!--PB_BUNDLE_END-->";

export interface SharedChannelScripts {
  /** window.__res=...; -- dùng cho channel không nén (htmlCompression=false). */
  resInitScript: string;
  /** window.__zip=...;+jszip lib -- dùng cho channel nén (htmlCompression=true). Rỗng nếu build không cần zip resource. */
  extraScript: string;
  /**
   * window.__pgAssetKeys=[[group,prop,kind],...];__pgPrefetchAssets(); — đặt riêng, KHÔNG gộp vào
   * resInitScript, vì rawBundle.ts's extractRawBundle() bóc lại window.__res bằng regex dựa vào việc nó
   * đứng NGAY TRƯỚC "window.playable_builder_channel=" (do commonScript set) — chèn thêm nội dung vào
   * giữa 2 chỗ đó sẽ làm regex đó nuốt nhầm cả đoạn này, hỏng việc parse JSON của resCache. Luôn đặt SAU
   * commonScript trong scriptParts (xem assembleChannel) nên không đụng gì tới ranh giới đó.
   */
  assetPrefetchScript: string;
}

/** Tính 3 script dùng chung cho mọi channel trong 1 lần build (không phụ thuộc channel cụ thể). */
export function computeSharedScripts(ctx: BuildContext): SharedChannelScripts {
  const resInitScript = "window.__res=" + JSON.stringify(ctx.resCache) + ";";
  let extraScript = "";
  if (ctx.zipBase64) {
    extraScript += `window.__zip = "${ctx.zipBase64}";`;
    extraScript += template("jszip.js");
  }
  const assetKeysJson = JSON.stringify(ctx.playgroundAssetKeys.map((k) => [k.group, k.prop, k.kind]));
  const assetPrefetchScript = ctx.playgroundAssetKeys.length > 0 ? `window.__pgAssetKeys=${assetKeysJson};__pgPrefetchAssets();` : "";
  return { resInitScript, extraScript, assetPrefetchScript };
}

export interface ChannelResult {
  /** Tên file cuối cùng (vd "ColorBlend_applovin.html" hoặc "ColorBlend_google.zip"). */
  outName: string;
  content: string | Uint8Array;
}

/** Ráp html/zip cuối cùng cho 1 channel. Không ghi file — caller tự quyết định ghi ở đâu. */
export async function assembleChannel(
  ctx: BuildContext,
  channel: ChannelConfig,
  shared: SharedChannelScripts,
): Promise<ChannelResult> {
  const { resInitScript, extraScript, assetPrefetchScript } = shared;
  const configName = channel.configName || channel.name;
  const commonScript = getCommonScript(channel.name);
  const outFileName = channel.htmlName || "index.html";

  let htmlName = channel.htmlName
    ? `${channel.name}_${channel.htmlName}.html`
    : `${channel.name}.html`;
  if (ctx.title) htmlName = `${ctx.title}_${htmlName}`;

  let zipName = channel.zipName
    ? `${channel.name}_${channel.zipName}.zip`
    : `${channel.name}.zip`;
  if (ctx.title) zipName = `${ctx.title}_${zipName}`;

  let metaHtml = getChannelScript(configName, "meta.html");
  if (channel.name === "unity" && ctx.unityInjectHtml) {
    metaHtml = metaHtml
      ? ctx.unityInjectHtml + "\n" + metaHtml
      : ctx.unityInjectHtml;
  }
  const headScript = getChannelScript(configName, "head.js");
  const bodyScriptFile = getChannelScript(configName, "script.js");
  const storeUrlScript = getStoreUrlScript(ctx.storeUrls);

  // assetPrefetchScript luôn đứng SAU commonScript — xem lý do ở SharedChannelScripts's doc comment
  // (không được chen vào giữa resInitScript và commonScript, phá regex bóc lại window.__res).
  let scriptParts: string[];
  if (channel.htmlCompression) {
    scriptParts = channel.splitRes
      ? [bodyScriptFile, storeUrlScript, commonScript, assetPrefetchScript]
      : [bodyScriptFile, storeUrlScript, extraScript, commonScript, assetPrefetchScript];
  } else {
    scriptParts = [bodyScriptFile, storeUrlScript, resInitScript, commonScript, assetPrefetchScript];
  }
  const bodyScriptInline = [PLAYGROUND_CONFIG_BOOTSTRAP, ...scriptParts].join(
    ";",
  );

  let html = addMetaToMeta(ctx.baseHtml, metaHtml);
  html = addScriptToHead(html, headScript);
  html = channel.embedRawBundle
    ? html.replace(
        "</body>",
        // Newline nằm TRONG cặp marker (không phải trước "</body>") để rawBundle.ts
        // strip đúng phần đã chèn thêm, không để sót ký tự nào khi bóc lại baseHtml gốc.
        () => `${RAW_BUNDLE_START}<script type="text/javascript">\n${bodyScriptInline}\n</script>\n${RAW_BUNDLE_END}</body>`,
      )
    : addScriptToBody(html, bodyScriptInline);

  let outName: string;
  let finalContent: string | Uint8Array;
  if (channel.outZip) {
    outName = zipName;
    let bodyScript = html;
    const zip = new JSZip();
    if (channel.splitRes) {
      zip.file("res.js", extraScript, { compression: "DEFLATE" });
      bodyScript = addMetaToMeta(bodyScript, "<script src='res.js'></script>");
    }
    const configContent = getChannelScript(configName, "config.json");
    if (configContent) {
      zip.file("config.json", configContent, { compression: "DEFLATE" });
      const configJson: ChannelConfigJson = JSON.parse(configContent);
      if (configJson.thumbnailName) {
        const thumbSrcPath = path.join(ctx.inputDir, configJson.thumbnailName);
        if (existsSync(thumbSrcPath)) {
          zip.file(configJson.thumbnailName, readBytes(thumbSrcPath), {
            compression: "DEFLATE",
          });
        } else {
          console.log(`[${configName}] : ${configJson.thumbnailName} no find`);
        }
      }
    }
    zip.file(outFileName, bodyScript, { compression: "DEFLATE" });
    finalContent = await zip.generateAsync({
      type: "uint8array",
      compression: "DEFLATE",
    });
  } else {
    outName = htmlName;
    finalContent = html;
  }

  return { outName, content: finalContent };
}
