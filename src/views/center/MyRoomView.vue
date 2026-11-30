<script>
import { ElMessage } from 'element-plus'
import { ArrowRight } from '@element-plus/icons-vue'
import { getBuildings, getRooms, getStudents, getStudentByStudentId } from '../../api/dorm'
import { getUserById, putUser } from '../../api/user'
import { useUserStore } from '../../stores/user'

/**
 * F5 我的寝室（尹佳怡分支融合版）
 *
 * 融合改动（组长交接书六件事）：
 *  - 任务1 接真实接口：myInfo / 室友列表全部改走 json-server（students / rooms / buildings 表），
 *    不再组件内硬编码「张三 + 李四王五赵六」
 *  - 任务2 登录人联动：登录人是 student01 = 陈晓明，从 Pinia 用户仓库按学号定位学生档案；
 *    寝室/楼栋/室友全部由 roomId 关联查询（一对多渲染）
 *  - 任务5 选项式 API 转换（课程 T1 口径）
 *  - 修改密码由「写死 123456」改为真实写库：GET /users/:id 校验旧密码 → PUT /users/:id 更新
 */
export default {
  name: 'MyRoomView',
  components: { ArrowRight },
  data() {
    return {
      userStore: useUserStore(),
      myStudent: null, // 当前登录学生的档案（含床位/专业/辅导员等丰富字段）
      buildings: [],
      rooms: [],
      students: [],
      loading: false,
      loadError: false,
      showProfileDialog: false,
      dialogVisible: false,
      currentMate: null,
      // 修改密码（真实写库版）
      showPwdDialog: false,
      pwdForm: { oldPwd: '', newPwd: '', confirmPwd: '' },
      pwdSubmitting: false
    }
  },
  computed: {
    pwdRules() {
      return {
        oldPwd: [{ required: true, message: '请输入旧密码', trigger: 'blur' }],
        newPwd: [
          { required: true, message: '请输入新密码', trigger: 'blur' },
          { min: 6, message: '至少 6 位', trigger: 'blur' }
        ],
        confirmPwd: [
          { required: true, message: '请确认新密码', trigger: 'blur' },
          {
            validator: (rule, value, callback) =>
              value !== this.pwdForm.newPwd ? callback(new Error('两次密码不一致')) : callback(),
            trigger: 'blur'
          }
        ]
      }
    },
    // 个人主卡信息：学生档案 + 年龄（按出生年推算）
    myInfo() {
      if (!this.myStudent) return {}
      const s = this.myStudent
      const age = s.birthday ? new Date().getFullYear() - Number(s.birthday.slice(0, 4)) : null
      return { ...s, age }
    },
    // 我的寝室（roomId 关联查询）
    myRoom() {
      if (!this.myStudent || !this.myStudent.roomId) return null
      return this.rooms.find((r) => r.id === this.myStudent.roomId) || null
    },
    buildingName() {
      if (!this.myRoom) return '—'
      const b = this.buildings.find((x) => x.id === this.myRoom.buildingId)
      return b ? b.name : '—'
    },
    // 房型：按容量推导（4 → 四人间）
    roomType() {
      if (!this.myRoom) return '—'
      const map = { 4: '四人间', 6: '六人间', 8: '八人间' }
      return map[this.myRoom.capacity] || `${this.myRoom.capacity}人间`
    },
    // 室友：同寝室的其他学生（students 床位数组去掉自己）
    roommates() {
      if (!this.myRoom) return []
      const myId = this.myStudent ? this.myStudent.id : -1
      const others = (this.myRoom.students || []).filter((id) => id !== myId)
      return others.map((id) => this.students.find((s) => s.id === id)).filter(Boolean)
    }
  },
  mounted() {
    this.init()
  },
  methods: {
    async init() {
      this.loading = true
      this.loadError = false
      // 学生档案 + 楼栋/寝室/学生名册并发拉取（宿舍上下文）
      const tasks = [getBuildings(), getRooms(), getStudents()]
      if (this.userStore.studentId) {
        tasks.push(getStudentByStudentId(this.userStore.studentId))
      }
      const [buildings, rooms, students, myStudent] = await Promise.all(tasks)
      this.loading = false
      if (buildings === null || rooms === null || students === null) {
        this.loadError = true
        this.buildings = this.rooms = this.students = []
        return
      }
      this.buildings = buildings
      this.rooms = rooms
      this.students = students
      this.myStudent = myStudent || null
    },
    // 室友详情（电话脱敏：他人电话不显示明文）
    showRoommateDetail(row) {
      this.currentMate = row
      this.dialogVisible = true
    },
    maskPhone(phone) {
      if (!phone) return '未填写'
      return phone.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2')
    },
    getStatusColor(status) {
      // 在寝绿 / 外出橙 / 请假灰
      if (status === '在寝') return 'success'
      if (status === '外出') return 'warning'
      return 'info'
    },

    /* ---------- 修改密码（真实写库：校验旧密码 → PUT users 表） ---------- */
    openPwdDialog() {
      this.showProfileDialog = false
      this.pwdForm = { oldPwd: '', newPwd: '', confirmPwd: '' }
      this.showPwdDialog = true
    },
    async submitPwdForm() {
      try {
        await this.$refs.pwdFormRef.validate()
      } catch {
        return // 校验未过：红字已提示
      }
      if (this.pwdSubmitting) return
      this.pwdSubmitting = true
      // 1) 取 users 表当前记录，校验旧密码（不再写死 123456）
      const user = await getUserById(this.userStore.userId)
      if (user === null) {
        this.pwdSubmitting = false
        ElMessage.error('接口服务不可用，请确认已运行 npm run server')
        return
      }
      if (user.password !== this.pwdForm.oldPwd) {
        this.pwdSubmitting = false
        ElMessage.error('旧密码不正确！')
        return
      }
      // 2) PUT 全量对象（json-server 全量替换）
      const res = await putUser(user.id, { ...user, password: this.pwdForm.newPwd })
      this.pwdSubmitting = false
      if (res === null) {
        ElMessage.error('修改失败：接口服务不可用')
        return
      }
      ElMessage.success('密码修改成功！新密码已写入 db.json（users 表）')
      this.showPwdDialog = false
    }
  }
}
</script>

<template>
  <div>
    <!-- 接口失败兜底 -->
    <el-empty
      v-if="loadError"
      description="接口服务不可用：请确认已运行 npm run server（json-server :3001）"
    >
      <el-button type="primary" @click="init">重新加载</el-button>
    </el-empty>

    <div v-else v-loading="loading">
      <!-- 1. 个人主卡（登录人真实档案：student01 = 陈晓明） -->
      <el-card
        class="profile-header"
        shadow="hover"
        style="cursor: pointer; margin-bottom: 24px"
        @click="showProfileDialog = true"
      >
        <div class="user-profile">
          <div class="avatar-section">
            <el-avatar
              :size="80"
              src="https://cube.elemecdn.com/0/88/03b0d39583f48206768a7534e55bcpng.png"
              class="user-avatar"
            />
          </div>
          <div class="info-section">
            <h2>
              {{ myInfo.name }} <el-tag size="small" type="success" effect="dark" round>学生</el-tag>
              <el-tag size="small" type="info" effect="plain" style="margin-left: 8px">
                {{ myInfo.status || '—' }} (最近: {{ myInfo.lastReturn || '—' }})
              </el-tag>
            </h2>
            <p class="sub-info">
              <span>学号：{{ myInfo.studentId }}</span>
              <el-divider direction="vertical" />
              <span>专业：{{ myInfo.major || '—' }}</span>
            </p>
          </div>
          <div class="contact-section">
            <div class="view-profile-link">
              <span>查看档案</span>
              <el-icon style="margin-left: 4px"><ArrowRight /></el-icon>
            </div>
          </div>
        </div>
      </el-card>

      <!-- 2. 寝室信息（roomId 关联查询：楼栋名 / 寝室号 / 房型 / 床位） -->
      <h3 class="section-title">寝室信息</h3>
      <el-descriptions border :column="2" style="margin-bottom: 24px">
        <el-descriptions-item label="楼栋">{{ buildingName }}</el-descriptions-item>
        <el-descriptions-item label="寝室号">
          {{ myRoom ? myRoom.roomNo + '室' : '未分配' }}
        </el-descriptions-item>
        <el-descriptions-item label="房型">{{ roomType }}</el-descriptions-item>
        <el-descriptions-item label="床位">{{ myInfo.bed || '—' }}</el-descriptions-item>
      </el-descriptions>

      <!-- 3. 室友列表（同寝室其他学生，来自 students 表） -->
      <h3 class="section-title">室友列表 (点击查看详情)</h3>
      <el-table :data="roommates" border style="width: 100%">
        <el-table-column label="头像" width="80" align="center">
          <template #default>
            <el-avatar :size="32" src="https://cube.elemecdn.com/0/88/03b0d39583f48206768a7534e55bcpng.png" />
          </template>
        </el-table-column>
        <el-table-column prop="name" label="姓名" width="100" />
        <el-table-column prop="studentId" label="学号" width="130" />
        <el-table-column prop="major" label="专业" />
        <el-table-column prop="bed" label="床位" width="100" />
        <el-table-column label="操作" width="120">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="showRoommateDetail(row)">查看详情</el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 4. 个人档案弹窗（本人信息，电话明文） -->
      <el-dialog v-model="showProfileDialog" title="个人档案" width="550px" align-center>
        <div class="profile-detail-content">
          <div class="dialog-header">
            <el-avatar :size="80" src="https://cube.elemecdn.com/0/88/03b0d39583f48206768a7534e55bcpng.png" />
            <h2>{{ myInfo.name }}</h2>
          </div>
          <el-descriptions :column="2" border>
            <el-descriptions-item label="学号">{{ myInfo.studentId }}</el-descriptions-item>
            <el-descriptions-item label="出生日期">{{ myInfo.birthday || '—' }}</el-descriptions-item>
            <el-descriptions-item label="班级">{{ myInfo.className || '—' }}</el-descriptions-item>
            <el-descriptions-item label="专业">{{ myInfo.major || '—' }}</el-descriptions-item>
            <el-descriptions-item label="学院">{{ myInfo.college || '—' }}</el-descriptions-item>
            <el-descriptions-item label="民族">{{ myInfo.ethnicity || '—' }}</el-descriptions-item>
            <el-descriptions-item label="年龄">{{ myInfo.age || '—' }}</el-descriptions-item>
            <el-descriptions-item label="辅导员">{{ myInfo.counselor || '—' }}</el-descriptions-item>
            <el-descriptions-item label="政治面貌">{{ myInfo.politics || '—' }}</el-descriptions-item>
            <el-descriptions-item label="联系电话">
              <!-- 本人看自己，明文展示 -->
              <span style="color: #409eff">{{ myInfo.phone }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="邮箱" :span="2">{{ myInfo.email || '—' }}</el-descriptions-item>
          </el-descriptions>
        </div>
        <template #footer>
          <el-button type="danger" plain @click="openPwdDialog">修改密码</el-button>
          <el-button @click="showProfileDialog = false">关闭详情</el-button>
        </template>
      </el-dialog>

      <!-- 5. 修改密码弹窗（真实写库：校验旧密码 → PUT /users/:id） -->
      <el-dialog v-model="showPwdDialog" title="修改密码" width="420px" align-center>
        <el-form ref="pwdFormRef" :model="pwdForm" :rules="pwdRules" label-width="90px">
          <el-form-item label="旧密码" prop="oldPwd">
            <el-input v-model="pwdForm.oldPwd" type="password" show-password />
          </el-form-item>
          <el-form-item label="新密码" prop="newPwd">
            <el-input v-model="pwdForm.newPwd" type="password" show-password />
          </el-form-item>
          <el-form-item label="确认新密码" prop="confirmPwd">
            <el-input v-model="pwdForm.confirmPwd" type="password" show-password />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="showPwdDialog = false">取消</el-button>
          <el-button type="primary" :loading="pwdSubmitting" @click="submitPwdForm">确认修改</el-button>
        </template>
      </el-dialog>

      <!-- 6. 室友详情弹窗（他人电话脱敏展示） -->
      <el-dialog v-model="dialogVisible" title="室友详情" width="420px" align-center>
        <div v-if="currentMate" class="mate-detail">
          <div class="avatar-box">
            <el-avatar :size="64" src="https://cube.elemecdn.com/0/88/03b0d39583f48206768a7534e55bcpng.png" />
          </div>
          <p><strong>姓名：</strong> {{ currentMate.name }}</p>
          <p><strong>性别：</strong> {{ currentMate.gender }}</p>
          <p><strong>政治面貌：</strong> {{ currentMate.politics || '—' }}</p>
          <p><strong>学号：</strong> {{ currentMate.studentId }}</p>
          <p><strong>班级：</strong> {{ currentMate.className || '—' }}</p>
          <p><strong>专业：</strong> {{ currentMate.major || '—' }}</p>
          <p><strong>床位：</strong> {{ currentMate.bed || '—' }}</p>
          <p>
            <strong>在寝状态：</strong>
            <el-tag size="small" :type="getStatusColor(currentMate.status)">{{ currentMate.status || '—' }}</el-tag>
          </p>
          <p>
            <strong>联系电话：</strong>
            <!-- 别人看你，脱敏并可直接拨打 -->
            <a :href="'tel:' + currentMate.phone" style="color: #409eff; text-decoration: none">
              {{ maskPhone(currentMate.phone) }}
            </a>
          </p>
          <p><strong>辅导员：</strong> {{ currentMate.counselor || '—' }}</p>
        </div>
        <template #footer>
          <el-button type="primary" @click="dialogVisible = false">关闭详情</el-button>
        </template>
      </el-dialog>
    </div>
  </div>
</template>

<style scoped>
.section-title {
  margin: 24px 0 12px;
  color: #303133;
  border-left: 4px solid #409eff;
  padding-left: 8px;
}

.profile-header {
  border-radius: 12px;
  background: linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%);
  border: 1px solid #e1e8ed;
  transition: transform 0.2s, box-shadow 0.2s;
}

.profile-header:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.08);
}

.user-profile {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px;
}

.avatar-section {
  flex-shrink: 0;
}

.user-avatar {
  border: 3px solid #fff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
}

.info-section {
  flex-grow: 1;
  margin-left: 20px;
}

.info-section h2 {
  margin: 0 0 8px 0;
  font-size: 22px;
  color: #2c3e50;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.sub-info {
  margin: 0;
  font-size: 14px;
  color: #606266;
}

.contact-section {
  text-align: right;
}

.view-profile-link {
  color: #409eff;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.profile-detail-content {
  padding: 10px;
}

.dialog-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 20px;
}

.dialog-header h2 {
  margin: 12px 0 0 0;
  color: #303133;
}

.mate-detail {
  line-height: 2;
  color: #333;
}

.mate-detail p {
  margin: 5px 0;
}

.avatar-box {
  text-align: center;
  margin-bottom: 16px;
}
</style>
