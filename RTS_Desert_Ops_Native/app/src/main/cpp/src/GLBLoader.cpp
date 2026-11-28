#include "GLBLoader.hpp"
#include "MiniJson.hpp"
#include <cstring>
#include <algorithm>
#include <limits>

namespace desert {
using mini::Value;
static size_t componentSize(int t){switch(t){case 5120:case 5121:return 1;case 5122:case 5123:return 2;case 5125:case 5126:return 4;default:return 0;}}
static int typeComponents(const std::string& t){if(t=="SCALAR")return 1;if(t=="VEC2")return 2;if(t=="VEC3")return 3;if(t=="VEC4")return 4;return 0;}
static const Value* arrAt(const Value* a,size_t i){return a&&a->type==Value::ARRAY&&i<a->array.size()?&a->array[i]:nullptr;}
static float readFloat(const uint8_t* p){float v=0;std::memcpy(&v,p,4);return v;}
static uint32_t readIndex(const uint8_t* p,int component){if(component==5121)return *p;if(component==5123){uint16_t v;std::memcpy(&v,p,2);return v;}uint32_t v;std::memcpy(&v,p,4);return v;}

TankAsset GLBLoader::load(const uint8_t* bytes,size_t size){
    TankAsset out;
    if(!bytes||size<20)return out;
    uint32_t magic=0,version=0,total=0;std::memcpy(&magic,bytes,4);std::memcpy(&version,bytes+4,4);std::memcpy(&total,bytes+8,4);
    if(magic!=0x46546c67||version!=2||total>size)return out;
    size_t off=12;const uint8_t* jsonData=nullptr;size_t jsonSize=0;const uint8_t* binData=nullptr;size_t binSize=0;
    while(off+8<=total){uint32_t n=0,t=0;std::memcpy(&n,bytes+off,4);std::memcpy(&t,bytes+off+4,4);off+=8;if(off+n>total)return out;if(t==0x4e4f534a){jsonData=bytes+off;jsonSize=n;}else if(t==0x004e4942){binData=bytes+off;binSize=n;}off+=n;}
    if(!jsonData||!binData)return out;
    std::string json(reinterpret_cast<const char*>(jsonData),jsonSize);mini::Parser parser(json.c_str());Value root=parser.parse();
    const Value* views=root.get("bufferViews");const Value* accessors=root.get("accessors");const Value* nodes=root.get("nodes");const Value* meshes=root.get("meshes");
    if(!views||!accessors||!nodes||!meshes)return out;

    auto accessorInfo=[&](int accessor,const uint8_t*& ptr,size_t& stride,size_t& count,int& comps,int& compType)->bool{
        const Value* a=arrAt(accessors,static_cast<size_t>(accessor));if(!a)return false;
        int viewIndex=mini::integer(a->get("bufferView"),-1);if(viewIndex<0)return false;
        const Value* view=arrAt(views,static_cast<size_t>(viewIndex));if(!view)return false;
        int component=mini::integer(a->get("componentType"),0);std::string type=a->get("type")?a->get("type")->str():"";
        comps=typeComponents(type);compType=component;size_t cs=componentSize(component);if(comps<=0||cs==0)return false;
        size_t start=static_cast<size_t>(mini::integer(view->get("byteOffset"),0))+static_cast<size_t>(mini::integer(a->get("byteOffset"),0));
        stride=static_cast<size_t>(mini::integer(view->get("byteStride"),static_cast<int>(cs*comps)));
        count=static_cast<size_t>(mini::integer(a->get("count"),0));
        if(start>binSize||count==0||stride<cs*comps||count>200000)return false;
        size_t need=(count-1)*stride+cs*comps;if(need>binSize-start)return false;
        ptr=binData+start;return true;
    };

    for(size_t ni=0;ni<nodes->array.size();++ni){
        const Value& node=nodes->array[ni];const Value* meshValue=node.get("mesh");if(!meshValue)continue;
        int meshIndex=static_cast<int>(meshValue->num(-1));if(meshIndex<0)continue;
        const Value* nodeName=node.get("name");std::string nodeLabel=nodeName?nodeName->str():"mesh";
        const Value* mesh=arrAt(meshes,static_cast<size_t>(meshIndex));if(!mesh)continue;
        const Value* primitives=mesh->get("primitives");if(!primitives)continue;
        for(size_t pi=0;pi<primitives->array.size();++pi){
            const Value& prim=primitives->array[pi];const Value* attrs=prim.get("attributes");if(!attrs)continue;
            const Value* posValue=attrs->get("POSITION");if(!posValue)continue;
            int posAccessor=static_cast<int>(posValue->num(-1));
            const uint8_t *posPtr=nullptr,*normPtr=nullptr,*uvPtr=nullptr,*pivotPtr=nullptr,*idxPtr=nullptr;
            size_t posStride=0,normStride=0,uvStride=0,pivotStride=0,idxStride=0;
            size_t vertexCount=0,normCount=0,uvCount=0,pivotCount=0,indexCount=0;
            int posComps=0,posType=0,normComps=0,normType=0,uvComps=0,uvType=0,pivotComps=0,pivotType=0,idxComps=0,idxType=0;
            if(!accessorInfo(posAccessor,posPtr,posStride,vertexCount,posComps,posType)||posType!=5126||posComps<3)continue;
            const Value* normalValue=attrs->get("NORMAL");if(normalValue)accessorInfo(static_cast<int>(normalValue->num(-1)),normPtr,normStride,normCount,normComps,normType);
            const Value* uvValue=attrs->get("TEXCOORD_0");if(uvValue)accessorInfo(static_cast<int>(uvValue->num(-1)),uvPtr,uvStride,uvCount,uvComps,uvType);
            const Value* pivotValue=attrs->get("_WHEEL_PIVOT");if(pivotValue)accessorInfo(static_cast<int>(pivotValue->num(-1)),pivotPtr,pivotStride,pivotCount,pivotComps,pivotType);
            const Value* indexValue=prim.get("indices");if(!indexValue||!accessorInfo(static_cast<int>(indexValue->num(-1)),idxPtr,idxStride,indexCount,idxComps,idxType))continue;
            if(idxComps!=1||(idxType!=5121&&idxType!=5123&&idxType!=5125))continue;
            CpuMesh m;m.name=nodeLabel; m.material=mini::integer(prim.get("material"),2);m.vertices.resize(vertexCount);m.indices.resize(indexCount);
            for(size_t i=0;i<vertexCount;i++){
                Vertex& v=m.vertices[i];const uint8_t* p=posPtr+i*posStride;v.px=readFloat(p);v.py=readFloat(p+4);v.pz=readFloat(p+8);
                v.nx=0;v.ny=1;v.nz=0;if(normPtr&&normCount==vertexCount&&normType==5126&&normComps>=3){p=normPtr+i*normStride;v.nx=readFloat(p);v.ny=readFloat(p+4);v.nz=readFloat(p+8);}
                v.u=v.v=0;if(uvPtr&&uvCount==vertexCount&&uvType==5126&&uvComps>=2){p=uvPtr+i*uvStride;v.u=readFloat(p);v.v=readFloat(p+4);}
                v.pivotX=v.pivotY=v.pivotZ=v.pivotSide=0;if(pivotPtr&&pivotCount==vertexCount&&pivotType==5126&&pivotComps>=4){p=pivotPtr+i*pivotStride;v.pivotX=readFloat(p);v.pivotY=readFloat(p+4);v.pivotZ=readFloat(p+8);v.pivotSide=readFloat(p+12);}
                v.cr=v.cg=v.cb=v.ca=1;
            }
            for(size_t i=0;i<indexCount;i++)m.indices[i]=readIndex(idxPtr+i*idxStride,idxType);
            if(!m.vertices.empty()&&!m.indices.empty())out.meshes.push_back(std::move(m));
        }
    }
    out.valid=out.meshes.size()>=5;
    return out;
}
}
