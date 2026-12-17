# 《MIRAGE☆CODE》全角色设定圣经（Visual & Character Bible）

> 本文件既是剧本撰写的性格与台词准绳，也是后续立绘生成、表情差分、UI 配色与配音演出的统一基准。

---

## 一、画风与视觉统一规范（美术锚点）

- **整体画风**：现代高品质日系 Galgame 赛璐璐精绘（参考柚子社近作：清透干净的线条、细腻渐变发丝高光、晶莹剔透的瞳孔反光、明亮柔和的青春色彩、干净利落的现代服饰设计）。
- **构图比例**：
  - 标准半身/膝上立绘：`1024×1536`（或 `2:3` 竖构图，透明背景 PNG，头部与肩部留白统一，方便同屏站位对齐）。
  - 场景背景图：`1920×1080`（16:9 宽屏，新海诚/现代日系动画感清透光影）。
  - 事件 CG：`1920×1080`（强叙事构图＋细腻光影情绪）。

---

## 二、角色档案总览

### 0. 神代 朔（Kamishiro Saku）— 男主角（玩家视角）
- **ID**：`saku` ｜ **代表色**：`#4A90D9`（晴空钴蓝）
- **身份**：高二转校生 / 情报事务所「白鸦」外勤特工，代号 **Rook（车）**
- **性格关键词**：靠谱老好人、家务料理全能、高情商吐槽役、外勤冷静但面对女孩子直球容易害羞。
- **立绘需求**：常规对话无主立绘，仅在事件 CG 中露脸（干净利落的深黑短发、温和明亮的深灰眸、修身制服/深色潜行夹克）。

---

### 1. 雾岛 汐（Kirishima Shio）— 官配 / 冰山学生会长 × 夜行怪盗
- **ID**：`shio` ｜ **代表色**：`#7FB8E8`（星夜银蓝）
- **年龄/年级**：17 岁 / 高二（学生会长）
- **特工代号**：**Silver（白银）**
- **外貌特征**：
  - 柔顺及腰银灰色长发，发尾微泛冷银光泽；清澈的冰蓝色眼眸，平时表情端庄清冷。
  - 身高约 163cm，身材修长匀称。
- **服装矩阵**：
  1. `uniform`（Demo 必做）：星穹学园深蓝镶银边西装校服＋酒红领结＋学生会臂章。
  2. `agent`（Demo 必做）：修身黑银配色短款战术风衣、高领紧身内搭、黑色半指黑客手套、银色装饰扣（可选半截面罩配件）。
  3. `casual`（后续扩展）：意外少女风的浅蓝色荷叶边连衣裙＋小巧斜挎包。
- **核心反差与语感**：
  - 平日措辞规范优雅、冷静干练；掉马或被戳破甜食控/害羞时语速骤快、结巴、硬用专业术语狡辩。
  - **口癖**：「……别误会，这只是为了应对突发状况的必要战术接触！」
- **Demo 必备表情差分（6 种）**：
  `normal`（清冷常态）/ `smile`（柔和浅笑）/ `serious`（任务锐利眼神）/ `shy`（耳尖红透眼神游移）/ `panic`（闹钟社死爆红崩溃）/ `smug`（强撑镇定微微鼓脸）
- **AI 生图基准 Prompt 锚点**：
  > `anime visual novel character sprite, Yuzusoft art style, refined cel-shaded anime illustration, luminous clear eyes, 1girl, solo, long straight silver-grey hair, icy blue eyes, elegant aloof student council president, [OUTFIT], [EXPRESSION], crisp lineart, soft lighting, solid flat white background, upper body to thighs, looking at viewer`

---

### 2. 浅仓 璃乃（Asakura Rino）— 毒舌慵懒黑客搭档 × “伪表妹”
- **ID**：`rino` ｜ **代表色**：`#8A7CF6`（电光靛紫）
- **年龄/年级**：16 岁 / 高二同班（档案伪装为男主远房表妹）
- **特工代号**：**Cipher（密文）**
- **外貌特征**：
  - 略带蓬松睡翘感的深靛蓝色齐肩短发（一侧别着发光小发卡）、猫眼形紫罗兰瞳、常戴简约银白/紫色降噪猫耳造型耳机（可挂颈）。
  - 身高约 154cm，娇小纤细。
- **服装矩阵**：
  1. `uniform`（Demo 必做）：松松垮垮披着针织开衫的学园校服，领结系得略歪，颈挂降噪耳机。
  2. `home`（后续/Demo 可选）：超大号白色印字连帽卫衣＋居家过膝袜（安全屋熬夜敲代码标配）。
- **核心反差与语感**：
  - 线上耳麦里是毒舌掌控全局的天才黑客，爱喊反差感十足的「哥哥～」整蛊男主；线下极度怕生、生活废柴、喜欢暗中撒娇等投喂。
  - **口癖**：「外勤评分 A+，察觉女生心意评分 F-，笨蛋 Rook。」
- **Demo 必备表情差分（5 种）**：
  `normal`（慵懒半眯眼）/ `smug`（毒舌坏笑）/ `sleepy`（困倦打哈欠）/ `shy`（被夸后脸红撇过头）/ `surprised`（计划被打断瞪大猫眼）
- **AI 生图基准 Prompt 锚点**：
  > `anime visual novel character sprite, Yuzusoft art style, refined cel-shaded anime illustration, 1girl, solo, slightly messy shoulder-length dark indigo blue hair, violet cat-like eyes, wearing futuristic sleek headphones around neck, petite genius hacker girl, [OUTFIT], [EXPRESSION], soft lighting, solid flat white background, upper body to thighs`

---

### 3. 橘 真昼（Tachibana Mahiru）— 阳光辣妹学妹 × 都市情报贩子＆狙击手
- **ID**：`mahiru` ｜ **代表色**：`#F5A623`（元气琥珀金）
- **年龄/年级**：15 岁 / 高一
- **特工代号**：**Flash（闪光）**
- **外貌特征**：
  - 明亮蜂蜜浅金色微卷高马尾（发尾带淡淡蜜桃粉渐变）、温暖琥珀瞳、灿烂小虎牙、时髦小耳饰。
  - 身高约 158cm，活力动感。
- **服装矩阵**：
  1. `uniform`（Demo 必做）：时尚辣妹风穿搭校服（米白针织背心＋格子短裙＋腕间手绳＋挂着可爱贴纸的迷你侦查控制器）。
  2. `agent`（后续扩展）：轻便机能露肩战术夹克＋额前护目镜。
- **核心反差与语感**：
  - 满嘴流行梗、热情自来熟、号称情报界与恋爱界双料老手；真被男主直球反撩一秒破防、纯情脸红到同手同脚。
  - **口癖**：「前辈这种老实人，在我的情报网里可是抢手货哦～♪」
- **Demo 必备表情差分（4 种）**：
  `normal`（灿烂虎牙笑）/ `wink`（俏皮比耶眨眼）/ `shy`（被反撩瞬间爆红慌乱）/ `tease`（拿无人机捉弄人坏笑）
- **AI 生图基准 Prompt 锚点**：
  > `anime visual novel character sprite, Yuzusoft art style, refined cel-shaded anime illustration, 1girl, solo, bright honey blonde high ponytail with soft peach pink tips, warm amber eyes, cute small fang, energetic fashionable gyaru junior student, [OUTFIT], [EXPRESSION], solid flat white background, upper body to thighs`

---

### 4. 绯宫 玲奈（Hinomiya Reina）— 温柔保健室老师 × 腹黑特工总指挥
- **ID**：`reina` ｜ **代表色**：`#D94B6E`（绯红酒酿）
- **年龄/身份**：23 岁 / 星穹学园保健室老师＆心理辅导员
- **特工代号**：**Queen（皇后）**（「白鸦」学园片区总指挥）
- **外貌特征**：
  - 优雅酒红色微卷长发松松低盘（留有柔美侧刘海）、狭长含笑的红棕/玫瑰金瞳、细框金丝眼镜、白皙优雅、身材曲线曼妙。
  - 身高约 167cm，年上御姐气场拉满。
- **服装矩阵**：
  1. `doctor`（Demo 必做）：优雅酒红/米白衬衫一步裙，外罩飘逸合身白色医师大褂，胸前别着隐藏加密芯片的工牌。
  2. `pajama`（后续个人线反差杀）：软绵绵的兔子连帽居家睡衣（反差爆表）。
- **核心反差与语感**：
  - 平日温柔从容、喜欢带着笑意逗弄纯情的男主；私下早起困难、房间乱糟糟，面对男主认真可靠的反客为主关怀时会一秒软化害羞。
  - **口癖**：「哎呀，朔君心跳这么快……要不要让姐姐亲自帮你检查一下？」
- **Demo 必备表情差分（4 种）**：
  `normal`（温柔含笑）/ `tease`（推眼镜腹黑挑逗笑）/ `serious`（下达作战指令时的冷艳干练）/ `shy`（罕见破防、微红着脸移开视线）
- **AI 生图基准 Prompt 锚点**：
  > `anime visual novel character sprite, Yuzusoft art style, refined cel-shaded anime illustration, 1girl, solo, mature elegant young school nurse, wavy wine-red hair in loose low bun, warm rose-gold eyes, thin gold-rimmed glasses, white doctor lab coat over chic blouse, [EXPRESSION], gentle teasing aura, solid flat white background, upper body to thighs`

---

### 5. 佐伯 莲（Saeki Ren）— 普通人死党 / 误解喜剧担当
- **ID**：`ren` ｜ **代表色**：`#5CC27E`（清爽薄荷绿）
- **定位**：同班活宝死党，对特工世界毫无察觉却次次用恋爱脑帮男主神级圆场。
- **Demo 视觉需求**：1 套校服立绘 × 3 种表情（`normal` / `grin` / `panic`），可放次优先级生成。
