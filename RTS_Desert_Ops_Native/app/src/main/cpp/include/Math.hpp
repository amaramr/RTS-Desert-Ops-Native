#pragma once
#include <cmath>
#include <algorithm>
#include <array>

namespace desert {
struct Vec2 { float x=0, y=0; };
struct Vec3 {
    float x=0, y=0, z=0;
    Vec3() = default;
    Vec3(float X,float Y,float Z):x(X),y(Y),z(Z){}
    Vec3 operator+(const Vec3& b) const { return {x+b.x,y+b.y,z+b.z}; }
    Vec3 operator-(const Vec3& b) const { return {x-b.x,y-b.y,z-b.z}; }
    Vec3 operator*(float s) const { return {x*s,y*s,z*s}; }
    Vec3& operator+=(const Vec3& b){x+=b.x;y+=b.y;z+=b.z;return *this;}
};
inline float dot(Vec3 a,Vec3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}
inline Vec3 cross(Vec3 a,Vec3 b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
inline float length(Vec3 a){return std::sqrt(dot(a,a));}
inline Vec3 normalize(Vec3 a){float l=length(a);return l>1e-6f?a*(1.0f/l):Vec3{0,1,0};}
inline float clampf(float v,float lo,float hi){return std::max(lo,std::min(hi,v));}
inline float wrapAngle(float v){while(v>3.14159265f)v-=6.2831853f;while(v< -3.14159265f)v+=6.2831853f;return v;}
struct Mat4 {
    std::array<float,16> v{};
    static Mat4 identity(){Mat4 m; m.v={1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1};return m;}
    static Mat4 translation(float x,float y,float z){Mat4 m=identity();m.v[12]=x;m.v[13]=y;m.v[14]=z;return m;}
    static Mat4 scale(float x,float y,float z){Mat4 m=identity();m.v[0]=x;m.v[5]=y;m.v[10]=z;return m;}
    static Mat4 rotationY(float a){Mat4 m=identity();float c=std::cos(a),s=std::sin(a);m.v[0]=c;m.v[2]=-s;m.v[8]=s;m.v[10]=c;return m;}
    static Mat4 rotationX(float a){Mat4 m=identity();float c=std::cos(a),s=std::sin(a);m.v[5]=c;m.v[6]=s;m.v[9]=-s;m.v[10]=c;return m;}
    static Mat4 rotationZ(float a){Mat4 m=identity();float c=std::cos(a),s=std::sin(a);m.v[0]=c;m.v[1]=s;m.v[4]=-s;m.v[5]=c;return m;}
    static Mat4 perspective(float fov,float aspect,float n,float f){Mat4 m;float t=1.0f/std::tan(fov*0.5f);m.v[0]=t/aspect;m.v[5]=t;m.v[10]=(f+n)/(n-f);m.v[11]=-1;m.v[14]=(2*f*n)/(n-f);return m;}
    static Mat4 lookAt(Vec3 eye,Vec3 center,Vec3 up){Vec3 f=normalize(center-eye),s=normalize(cross(f,up)),u=cross(s,f);Mat4 m=identity();m.v[0]=s.x;m.v[1]=u.x;m.v[2]=-f.x;m.v[4]=s.y;m.v[5]=u.y;m.v[6]=-f.y;m.v[8]=s.z;m.v[9]=u.z;m.v[10]=-f.z;m.v[12]=-dot(s,eye);m.v[13]=-dot(u,eye);m.v[14]=dot(f,eye);return m;}
};
inline Mat4 operator*(const Mat4&a,const Mat4&b){Mat4 r;for(int c=0;c<4;c++)for(int row=0;row<4;row++){r.v[c*4+row]=0;for(int k=0;k<4;k++)r.v[c*4+row]+=a.v[k*4+row]*b.v[c*4+k];}return r;}
inline Vec3 transformPoint(const Mat4&m,Vec3 p){float x=m.v[0]*p.x+m.v[4]*p.y+m.v[8]*p.z+m.v[12];float y=m.v[1]*p.x+m.v[5]*p.y+m.v[9]*p.z+m.v[13];float z=m.v[2]*p.x+m.v[6]*p.y+m.v[10]*p.z+m.v[14];float w=m.v[3]*p.x+m.v[7]*p.y+m.v[11]*p.z+m.v[15];if(std::abs(w)>1e-6f){x/=w;y/=w;z/=w;}return{x,y,z};}
}
