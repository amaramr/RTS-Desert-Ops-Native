#pragma once

#include <GLES3/gl3.h>
#include "math/Math3D.h"

namespace rts {

class Shader {
public:
    Shader() = default;
    ~Shader();

    bool compile(const char* vertSrc, const char* fragSrc);
    void use() const { glUseProgram(mProgram); }
    void destroy();

    GLint getUniform(const char* name) const { return glGetUniformLocation(mProgram, name); }
    void setMat4(GLint loc, const Mat4& mat) const { glUniformMatrix4fv(loc, 1, GL_FALSE, mat.m); }
    void setVec3(GLint loc, const Vec3& v) const { glUniform3f(loc, v.x, v.y, v.z); }
    void setFloat(GLint loc, float v) const { glUniform1f(loc, v); }

private:
    GLuint compileStage(GLenum type, const char* src);
    GLuint mProgram = 0;
};

} // namespace rts
