#include "Shaders.hpp"
namespace desert {
const char* VERTEX_SHADER=R"(
#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUv;
layout(location=3) in vec4 aWheelPivot;
layout(location=4) in vec4 aColor;
layout(location=5) in vec4 aI0;
layout(location=6) in vec4 aI1;
layout(location=7) in vec4 aI2;
layout(location=8) in vec4 aI3;
layout(location=9) in vec4 aInstanceColor;
uniform mat4 uMvp;
uniform mat4 uModel;
uniform float uWheelL;
uniform float uWheelR;
uniform float uHasWheelPivot;
uniform float uInstanced;
out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out vec4 vColor;
void main(){
    vec3 p=aPosition; vec3 n=aNormal;
    if(uHasWheelPivot>0.5){
        float side=step(0.0,aWheelPivot.w);
        float angle=mix(uWheelR,uWheelL,side)*abs(aWheelPivot.w);
        float c=cos(angle),s=sin(angle);
        float dy=p.y-aWheelPivot.y, dz=p.z-aWheelPivot.z;
        p.y=aWheelPivot.y+dy*c-dz*s; p.z=aWheelPivot.z+dy*s+dz*c;
        n=vec3(n.x,n.y*c-n.z*s,n.y*s+n.z*c);
    }
    mat4 inst=mat4(1.0);
    if(uInstanced>0.5) inst=mat4(aI0,aI1,aI2,aI3);
    mat4 model=uModel*inst;
    vec4 wp=model*vec4(p,1.0);
    vWorldPos=wp.xyz;vNormal=normalize(mat3(model)*n);vUv=aUv;
    vColor=aColor*(uInstanced>0.5?aInstanceColor:vec4(1.0));
    gl_Position=uMvp*inst*vec4(p,1.0);
}
)";
const char* FRAGMENT_SHADER=R"(
#version 300 es
precision highp float;
in vec3 vWorldPos;in vec3 vNormal;in vec2 vUv;in vec4 vColor;
uniform sampler2D uTexture;
uniform sampler2D uNormalTexture;
uniform int uTextureMode;
uniform float uTrackOffset;
uniform float uUseNormal;
uniform float uUnlit;
uniform float uDamage;
uniform vec3 uCamera;
out vec4 fragColor;
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453);float b=fract(sin(dot(i+vec2(1.,0.),vec2(127.1,311.7)))*43758.5453);float c=fract(sin(dot(i+vec2(0.,1.),vec2(127.1,311.7)))*43758.5453);float d=fract(sin(dot(i+vec2(1.,1.),vec2(127.1,311.7)))*43758.5453);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
void main(){
    vec4 base=vColor;
    vec2 uv=vUv;
    if(uTextureMode==1){base*=texture(uTexture,uv);}
    else if(uTextureMode==2){uv.y+=uTrackOffset;base*=texture(uTexture,uv);}
    else if(uTextureMode==3){float n=noise(vWorldPos.xz*3.7);base.rgb*=.92+n*.14;}
    if(uDamage>0.0){base.rgb=mix(base.rgb,base.rgb*vec3(.60,.48,.37)+vec3(.09,.035,.015),clamp(uDamage,0.0,1.0));}
    vec3 normal=normalize(vNormal);
    if(uUseNormal>0.5&&uTextureMode==1){
        vec3 mapN=texture(uNormalTexture,uv).xyz*2.0-1.0;
        vec3 dp1=dFdx(vWorldPos),dp2=dFdy(vWorldPos);vec2 duv1=dFdx(uv),duv2=dFdy(uv);
        vec3 T=normalize(dp1*duv2.y-dp2*duv1.y);vec3 B=normalize(-dp1*duv2.x+dp2*duv1.x);
        normal=normalize(mat3(T,B,normal)*mapN);
    }
    vec3 lightDir=normalize(vec3(.58,.72,.42));
    float direct=max(dot(normal,lightDir),0.0);
    float hemi=mix(.78,1.06,clamp(normal.y*.5+.5,0.0,1.0));
    float lighting=(uUnlit>.5)?1.0:(hemi+direct*.27);
    vec3 color=base.rgb*lighting;
    float dist=distance(uCamera,vWorldPos);float fog=smoothstep(42.0,158.0,dist);
    color=mix(color,vec3(.82,.76,.65),fog*.9);
    fragColor=vec4(color,base.a);
}
)";
}
