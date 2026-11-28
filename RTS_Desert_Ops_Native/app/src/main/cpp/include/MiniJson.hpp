#pragma once
#include <string>
#include <vector>
#include <cstdlib>
#include <cctype>

namespace desert { namespace mini {
struct Value {
    enum Type {NUL, BOOL, NUMBER, STRING, ARRAY, OBJECT} type=NUL;
    bool boolean=false; double number=0; std::string string;
    std::vector<Value> array; std::vector<std::pair<std::string,Value>> object;
    const Value* get(const char* key) const { if(type!=OBJECT)return nullptr;for(const auto& p:object)if(p.first==key)return &p.second;return nullptr; }
    const Value& at(size_t i) const { static Value nil;return type==ARRAY&&i<array.size()?array[i]:nil; }
    double num(double fallback=0) const {return type==NUMBER?number:fallback;}
    std::string str(const std::string& fallback={}) const {return type==STRING?string:fallback;}
};
class Parser {
public:
    explicit Parser(const char* p):p_(p){}
    Value parse(){skip();return value();}
private:
    const char* p_;
    void skip(){while(*p_&&std::isspace(static_cast<unsigned char>(*p_)))++p_;}
    std::string text(){std::string s;if(*p_!='"')return s;++p_;while(*p_&&*p_!='"'){char c=*p_++;if(c=='\\'){char e=*p_++;switch(e){case '"':s+='"';break;case '\\':s+='\\';break;case '/':s+='/';break;case 'b':s+='\b';break;case 'f':s+='\f';break;case 'n':s+='\n';break;case 'r':s+='\r';break;case 't':s+='\t';break;case 'u':for(int i=0;i<4&&*p_;i++)++p_;s+='?';break;default:s+=e;}}else s+=c;}if(*p_=='"')++p_;return s;}
    Value value(){skip();Value v;char c=*p_;if(c=='{'){v.type=Value::OBJECT;++p_;skip();while(*p_&&*p_!='}'){skip();std::string k=text();skip();if(*p_==':')++p_;Value x=value();v.object.emplace_back(k,std::move(x));skip();if(*p_==','){++p_;skip();}else break;}if(*p_=='}')++p_;return v;}if(c=='['){v.type=Value::ARRAY;++p_;skip();while(*p_&&*p_!=']'){v.array.push_back(value());skip();if(*p_==','){++p_;skip();}else break;}if(*p_==']')++p_;return v;}if(c=='"'){v.type=Value::STRING;v.string=text();return v;}if(c=='t'&&p_[1]=='r'){p_+=4;v.type=Value::BOOL;v.boolean=true;return v;}if(c=='f'&&p_[1]=='a'){p_+=5;v.type=Value::BOOL;return v;}if(c=='n'&&p_[1]=='u'){p_+=4;return v;}char* end=nullptr;v.type=Value::NUMBER;v.number=std::strtod(p_,&end);if(end==p_){v.type=Value::NUL;if(*p_)++p_;}else p_=end;return v;}
};
inline const Value* get(const Value& v,const char* key){return v.get(key);}
inline int integer(const Value* v,int fallback=0){return v?static_cast<int>(v->num(fallback)):fallback;}
}}
