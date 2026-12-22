// 每条记录只有一个原文定位。并列资料分行，避免把名录的“时代”推断为落成年。
function fact(tags, source, locator, zh, en, uncertain = false) {
  return { topics: tags.split(" "), source, locator, zh, en, uncertain };
}

const guidePlaces = [
  {
    id: "bagong", zh: "巴公房子", en: "Bagong House",
    aliases: ["武汉风貌巴公邸酒店", "巴公邸酒店", "巴公邸", "巴公楼", "巴公公寓", "巴公房", "八公房子", "巴公", "Ba Gong House", "Bagong Mansion", "Banov Mansion", "Bagong", "Bagon House"],
    prompts: ["founder", "style", "repair"],
    facts: [
      fact("where", "J", "第42项 · 地点", "鄱阳街、洞庭街与兰陵路围合处", "Between Poyang St, Dongting St and Lanling Rd"),
      fact("story date start founder name tea", "B1", "巴诺夫兄弟与营建年代", "人们口中的“大巴公”和“小巴公”，是做茶叶生意的俄国巴诺夫兄弟。两人合建的这座公寓，1901 年动工，1910 年落成。", "The two Banov brothers, Russian tea merchants known locally as the elder and younger Bagong, built this apartment house. Work began in 1901 and finished in 1910."),
      fact("story style material shape", "B1", "建筑风格与尖阁", "沿着红砖外墙走到转角，两面墙收成一个尖角。楼体平面呈三角形，砖木结构，拱券、立柱和曲栏是这座古典复兴式公寓的细节。", "Follow the red brick walls to the pointed corner. The triangular apartment block has a brick and timber structure, with arches, columns and curved balustrades in the Classical Revival style."),
      fact("story courtyard shape layout", "B2", "大、小巴公与天井", "转角里面还有一个三角形。靠兰陵路的是大巴公，靠黎黄陂路的是小巴公，两座楼之间围出一方三角天井。", "There is another triangle inside. The larger block faces Lanling Road and the smaller one faces Lihuangpi Road. Together they enclose a triangular courtyard."),
      fact("floors", "B2", "地上及地下层数", "三层在地面以上，另有一层地下室，合计四层。", "There are three storeys above ground and a basement, four levels in all."),
      fact("use residents", "B4", "讲解员介绍公寓住户", "公寓原来供俄国侨商和外国洋行的高级职员居住。", "The apartments originally housed Russian merchants and senior staff of foreign trading firms."),
      fact("repair brick", "B1", "清水墙的修补工序", "修缮人员先去掉旧粉刷层，再用调过色的砖粉和老砖补墙，重新勾缝、打磨，最后做防水处理。", "Restorers removed the render, patched the wall with colour-matched brick powder and old bricks, repointed the joints, smoothed the surface and applied a water repellent."),
      fact("repair stairs", "B3", "木楼梯与门窗五金", "原有的 10 座木楼梯都保留了。缺失的雕花照旧纹样补配，门窗五金也依照现场找到的原件定制。", "All ten wooden staircases survived. Carpenters followed the old carvings to fill gaps, and surviving fittings served as patterns for new door and window hardware."),
      fact("reuse hotel", "B3", "酒店改造及茶道展览", "2024 年 12 月的报道记录了它改作武汉风貌巴公邸酒店的过程，一楼大巴公中庭设有万里茶道展览馆。", "A December 2024 report described its conversion into the Wuhan Fengmao Bagongdi Hotel, with a Tea Road exhibition in the larger block’s ground-floor atrium."),
      fact("apartments layout", "B1", "还原内部空间 · 原设计", "最初的设计有 29 套公寓、5 套商铺和少量单间。修缮团队进场时，里面已经被分隔成了 437 间房。", "The original plan had 29 apartments, five shops and a few single rooms. By the time restorers arrived the interior had been divided into 437 rooms."),
      fact("repairPlan", "L", "巴公房子修缮规划与勘察", "修缮规划在 2018 年启动。项目组先走访老住户、查阅档案，再请文保专家一起辨认原来的格局。", "Planning began in 2018. The team interviewed former residents, consulted archives and worked with conservation specialists to recover the layout."),
      fact("tip", "B1", "三角形楼体的尖阁", "尖角三楼有一间形如僧侣帽的厅室，报道记下了它的名字“俄国缠头尖”。", "The article records the nickname “俄国缠头尖” for a room shaped like a monk’s cap on the third floor of the pointed corner."),
      fact("protect tea", "B2", "保护沿革", "1993 年巴公房子进入武汉首批一级优秀历史建筑名录。2019 年作为万里茶道遗产点进入中国世界文化遗产预备名单，2021 年列入第八批湖北省文物保护单位。", "Wuhan listed it as a Grade I historic building in 1993. It entered China’s tentative World Heritage list as a Tea Road site in 2019 and the eighth group of Hubei’s provincial protected sites in 2021."),
      fact("protect", "T", "新增六处省级文物保护单位", "市文旅局公布的这批新增省级文保单位中，巴公房子与俄商新泰茶厂水塔、顺丰茶栈旧址一同列名。", "Wuhan’s cultural bureau lists Bagong House in the same provincial group as the Xintai Tea Factory water tower and the former Shunfeng tea warehouse.")
    ]
  },
  {
    id: "pinghe", zh: "平和打包厂", en: "Pinghe Packing Factory",
    aliases: ["平和打包厂旧址", "平和打包场", "平和打包廠", "平和洋行", "打包厂", "多牛世界", "Ping He Packing Factory", "Pinghe Packaging Factory", "Pinghe Packing Plant", "Pinghe", "Liddell Brothers"],
    prompts: ["use", "flood", "reuse"],
    facts: [
      fact("where", "J", "第54项 · 地点", "青岛路10–12号，鄱阳街路口", "10–12 Qingdao Rd, at Poyang St"),
      fact("story date founder use cargo", "P2", "打包基地与水运", "1905 年建成的平和打包厂，是英国平和洋行的打包基地。棉花和药材在这里被压紧、捆好，再沿长江运往欧洲。", "Completed in 1905 for the British trading firm Pinghe, this plant compressed cotton and medicinal herbs into bales. The cargo travelled down the Yangtze on its way to Europe."),
      fact("story feature material brick flood", "P2", "石柱水位线与外墙", "顺着墙面往上看，底部的青砖渐渐换成了红砖。石柱上还记着另一段历史，一道刻痕标出了 1931 年武汉大洪水的最高水位。", "Look up the wall to see grey brick give way to red. A mark on a stone column records the high-water line of the 1931 Wuhan flood."),
      fact("style layout feature", "P", "青岛路厂房遗存", "七栋连体厂房里，阜成红砖、燕尾形的钢梁、滑道与消防喷淋系统都留了下来。", "Seven connected factory buildings retain Fucheng red bricks, dovetail steel beams, chutes and a sprinkler system."),
      fact("repair", "P2", "保护修缮时间", "保护修缮从 2017 年持续到 2024 年，项目获得联合国教科文组织亚太文化遗产保护荣誉奖。", "Conservation ran from 2017 to 2024. The project received an honour in the UNESCO Asia-Pacific Awards for Cultural Heritage Conservation."),
      fact("story reuse", "P", "多牛世界时尚创意产业园", "修复后的厂房成了多牛世界时尚创意产业园。书店、咖啡店和办公室沿用了老厂房的空间。", "The restored plant became the Duoniu World creative park. Bookshops, cafés and offices moved into the factory spaces."),
      fact("protect", "J", "第54项 · 级别、公布时间", "江岸区名录列为武汉市级文物保护单位，公布年份为 2011 年。", "The district register lists the factory as a municipal heritage site designated in 2011.")
    ]
  },
  {
    id: "gude", zh: "古德寺", en: "Gude Temple",
    aliases: ["圆通宝殿", "Yuantong Hall", "古德禅寺", "古德茅蓬", "古德茅棚", "古徳寺", "Gu De Temple", "Gude Si", "Gude"],
    prompts: ["towers", "windows", "date"],
    facts: [
      fact("where", "J", "第9项 · 地点", "工农兵路24号", "24 Gongnongbing Rd"),
      fact("story date start founder name use", "G", "《武汉市志》所述沿革", "古德寺起于一座小庙。1877 年，隆希禅师在这里建起古德茅蓬。民国初年，昌宏法师主持扩建，寺名改为古德寺。", "The Buddhist temple began in 1877 as a small sanctuary called Gude Maopeng, founded by the monk Longxi. In the early Republic, the monk Changhong enlarged it and renamed it Gude Temple."),
      fact("date", "G", "圆通宝殿开建与完工时间", "圆通宝殿于 1926 年完工。", "Yuantong Hall was completed in 1926."),
      fact("start", "G", "圆通宝殿开建时间的两种考证", "圆通宝殿确切的开工年份暂无确切资料。报道列出 1914 年与 1921 年两种说法。", "No confirmed start year is available for Yuantong Hall. The account records both 1914 and 1921.", true),
      fact("story feature towers", "G", "上塔下寺与屋顶佛塔", "试着从地面数数圆通宝殿的塔。屋顶共有 9 座佛塔，人在地面上一次最多只能看见 7 座。", "Try counting the pagodas on Yuantong Hall. There are nine on the roof, though at most seven can be seen at once from ground level."),
      fact("story style windows", "G", "大殿外墙与花窗", "有些窗很像欧洲哥特式教堂的花窗。大殿外墙有 36 个玫瑰花窗、62 个八卦形小窗和 4 个尖拱窗。", "Some windows recall a European Gothic church. The hall has 36 rose windows, 62 small octagonal windows and four pointed-arch windows on its outer walls."),
      fact("style", "G", "柱头、拱券与塔顶装饰", "外廊柱头借用了古希腊柱式的卷涡和卷草纹，殿顶的塔又结合了中式廊亭与缅甸佛寺的群塔造型。", "The capitals draw on Greek scrolls and foliage. The roof combines the shapes of Chinese pavilions with clusters of pagodas seen at Burmese temples."),
      fact("inscription", "G", "寺内资料所记题名者", "据该文转述的寺内资料，1914 年黎元洪为古德寺题写了竖版寺名。", "According to temple records cited in the article, Li Yuanhong inscribed the vertical temple name in 1914."),
      fact("protect", "J", "第9项 · 级别、公布时间", "古德寺于 2013 年列为全国重点文物保护单位。", "Gude Temple received national heritage protection in 2013.")
    ]
  },
  {
    id: "august", zh: "八七会议会址", en: "August 7 Conference Site",
    aliases: ["八七会议会址纪念馆", "八七会议旧址", "八七会址", "八七会议", "87会议", "八·七会议", "怡和新房", "August 7th Conference Site", "August 7 Meeting", "August 7 Conference", "August Seventh Conference", "7 August Conference", "August 7th Meeting"],
    prompts: ["event", "use", "opening"],
    facts: [
      fact("where", "A1", "纪念馆地址及旧门牌", "鄱阳街139号，原三教街41号", "139 Poyang St, formerly 41 Sanjiao St"),
      fact("story date use name style", "A2", "开篇 · 怡和新房", "这排房子原叫怡和新房，1920 年落成，是把商铺和住宅放在一起的联排公寓。", "The row was completed in 1920 as Yihe Xinfang, a terrace combining shops and apartments."),
      fact("story room", "A2", "与会者回忆和实地踏勘", "会议在鄱阳街 139 号二楼举行。确认这间屋子时，研究者对照了当年参会者的回忆，还到现场反复踏勘。", "The conference met on the second floor of 139 Poyang Street. Researchers compared participants’ recollections with repeated site visits to identify the room."),
      fact("story event decision people", "A1", "纪念馆简介 · 会议内容", "1927 年 8 月 7 日，中共中央召开紧急会议，确定土地革命和武装起义的方针，选出以瞿秋白为首的临时中央政治局。", "On 7 August 1927 the CPC Central Committee held an emergency meeting. It adopted a policy of agrarian revolution and armed uprising and elected a provisional Political Bureau headed by Qu Qiubai."),
      fact("opening reuse repair", "A1", "建馆与正式开放", "会址在 1978 年恢复原貌并设立纪念馆，当年 8 月 7 日正式开放。", "The site was restored and turned into a memorial museum in 1978. It opened on 7 August that year."),
      fact("inscription", "A2", "初建纪念馆与题写馆标", "1980 年 5 月 20 日，邓小平为纪念馆题写“八七会议会址”馆标。", "Deng Xiaoping wrote the inscription for the museum sign on 20 May 1980."),
      fact("protect", "J", "第1项 · 级别、公布时间", "1982 年，八七会议会址被列为全国重点文物保护单位。", "The conference site received national heritage protection in 1982.")
    ]
  },
  {
    id: "station", zh: "大智门火车站", en: "Dazhimen Station",
    aliases: ["大智门火车站候车厅", "大智门车站", "大智门站", "大智门", "大智門", "Dazhi Men Station", "Dazhimen Railway Station", "Dazhimen Train Station", "Dazhimen"],
    prompts: ["line", "stop", "start"],
    facts: [
      fact("where", "J", "第2项 · 候车厅地点", "京汉街", "Jinghan St"),
      fact("story date opening use", "D", "大智门火车站 · 投入使用与水陆联运", "大智门火车站在 1903 年投入使用。从车站沿车站路等道路能接到长江码头，铁路和江运在这里衔接。", "Dazhimen Station entered service in 1903. Roads including Chezhan Road connected the station to Yangtze wharves, linking rail and river transport."),
      fact("story style line clock", "D3", "京汉铁路终点钟楼", "抬头看钟楼，它在 1903 年就已立在这里，是京汉铁路终点的标志。", "The clock tower has stood here since 1903. It marked the terminus of the Beijing–Hankou railway."),
      fact("style protect", "D2", "漫游线路第一站", "这座法式车站于 2001 年 6 月 25 日列入第五批全国重点文物保护单位。", "This French-style station joined the fifth group of nationally protected heritage sites on 25 June 2001."),
      fact("story stop", "D", "大智门火车站 · 新站建成", "1991 年 10 月 1 日，新汉口火车站建成后，大智门站停用。新站沿用了老站的建筑特色。", "Dazhimen closed on 1 October 1991 when the new Hankou station was completed. The new station carried over features of the old building."),
      fact("start", "D", "大智门火车站 · 始建时间", "始建年份暂无确切资料。这篇市政府门户报道写作 1898 年。", "No confirmed start year is available. This city portal article gives 1898.", true),
      fact("start", "D2", "漫游线路第一站 · 始建时间", "另一篇同平台报道写作 1903 年。", "Another report on the same portal gives 1903.", true)
    ]
  },
  {
    id: "zhan", zh: "詹天佑故居", en: "Zhan Tianyou’s Residence",
    aliases: ["武汉詹天佑故居博物馆", "詹天佑故居博物馆", "詹天佑旧居", "詹天佑故居陈列馆", "詹天佑", "Jeme Tien Yow Residence", "Jeme Tien Yow", "Zhan Tianyou Residence", "Zhan Tianyou", "Zhan Tian You"],
    prompts: ["residents", "line", "opening"],
    facts: [
      fact("where", "M", "詹天佑故居博物馆 · 地址", "洞庭街65号，原鄂哈街9号", "65 Dongting St, formerly 9 Eha St"),
      fact("story residents line use", "M", "詹天佑故居博物馆 · 居住时间和铁路", "从 1912 年到 1919 年，詹天佑在这里住到生命的最后一年。那段时间，他主持修建的是汉粤川铁路。", "Railway engineer Zhan Tianyou, also known as Jeme Tien Yow, lived here from 1912 until his death in 1919 while overseeing construction of the Han–Yue–Chuan railway."),
      fact("story opening reuse", "M", "故居陈列馆沿革", "故居陈列馆于 1993 年 4 月 26 日对外开放，2016 年并入江汉关博物馆。", "The exhibition at the residence opened on 26 April 1993. In 2016 the site became part of Jianghan Customs Museum."),
      fact("collection", "M", "故居博物馆 · 馆藏和展陈", "市文旅局的场馆简介记录了 43 件定级藏品，其中有 3 件一级藏品。展览还用照片和场景复原讲述詹天佑的生平。", "The bureau profile records 43 graded objects, including three first-grade items. Photographs and reconstructed scenes trace the engineer’s life."),
      fact("protect", "J", "第3项 · 级别、公布时间", "詹天佑故居于 2001 年列为全国重点文物保护单位。", "The residence received national heritage protection in 2001.")
    ]
  },
  {
    id: "orthodox", zh: "汉口东正教堂", en: "Hankou Orthodox Church",
    aliases: ["汉口东正教堂(俄)", "东正教堂", "俄国东正教堂", "俄国教堂", "Russian Orthodox Church", "Orthodox Church", "Alexander Nevsky Church"],
    prompts: ["date", "protect", "repair"],
    facts: [
      fact("where", "J", "第33项 · 地点", "鄱阳街38号", "38 Poyang St"),
      fact("date start", "J", "第33项 · 汉口东正教堂（俄）时代栏", "教堂确切的落成年份暂无确切资料。江岸区名录的时代栏写的是 1892 至 1895 年。", "No confirmed completion year is available here. The Jiang’an register gives a period of 1892–1895.", true),
      fact("date start", "H", "第六批 · 序号505（条目60）汉口东正教堂", "湖北省文旅厅的名录则记为 1893 年。两份名录都使用“时代”一栏，未分别标出开工日和竣工日。", "The provincial register gives 1893. Both records list a period or date without separate start and completion dates.", true),
      fact("story protect", "J", "第33项 · 级别、公布时间", "汉口东正教堂于 2014 年列为湖北省文物保护单位。", "The church was listed as a provincial heritage site in 2014."),
      fact("repair", "U", "加强遗产点保护 · 教堂保护展示工程", "据 2025 年 7 月的提案答复，省文旅厅已批准保护展示工程立项，当时正在推进修缮方案编制。", "A July 2025 government reply records provincial approval for a conservation and display project. A restoration plan was being prepared at that time."),
      fact("repair link", "O", "平和坊改造项目", "江岸区在 2020 年启动平和坊改造，将东正教堂和旁边的平和打包厂串联起来。", "The Pinghefang project launched in 2020 linked the church to the nearby Pinghe Packing Factory.")
    ]
  },
  {
    id: "hsbc", zh: "汉口汇丰银行旧址", en: "Hankou HSBC Building",
    aliases: ["汇丰银行旧址", "汉口汇丰银行大楼", "汉口汇丰银行", "汇丰银行大楼", "汇丰旧址", "汇丰银行", "汇丰", "HSBC汉口", "Former HSBC Building", "HSBC Building in Hankou", "HSBC Building", "HSBC"],
    prompts: ["style", "use", "protect"],
    facts: [
      fact("where", "J", "第5项 · 汉口汇丰银行旧址地点", "沿江大道143号", "143 Yanjiang Ave"),
      fact("story style feature columns material", "W", "印刷页55 · 两侧19幢历史建筑一段", "沿江看这排银行旧楼，可以凭高大的石柱找汇丰。文史资料记载，它的外廊立着 10 根爱奥尼式花岗岩柱。", "Look for a line of tall stone columns along the riverfront. The historical account describes ten Ionic granite columns in the HSBC building’s outer colonnade."),
      fact("story use", "D3", "沿江大道银行老楼和金库", "这曾是银行用房。市政府门户的报道提到，汇丰和麦加利当年都在沿江大道这排老楼里设置了金库。", "The riverfront once housed bank vaults. A city portal account places both HSBC’s and the Chartered Bank’s vaults in this row of buildings."),
      fact("date start", "J", "第5项 · 汉口汇丰银行旧址时代栏", "确切建造年份暂无确切资料。区名录把汉口汇丰银行旧址的时代记为清至民国。", "No confirmed construction year is available here. The district register gives a broad span from the Qing dynasty to the Republican era.", true),
      fact("story protect", "J", "第5项 · 汉口汇丰银行旧址级别、公布时间", "这栋楼属于汉口近代建筑群，区名录记载的国家级文保公布年份是 2006 年。", "The Hankou modern architectural group includes this building. The district register records 2006 for its national designation.")
    ]
  },
  {
    id: "bank", zh: "华俄道胜银行旧址", en: "Russo-Chinese Bank",
    aliases: ["汉口华俄道胜银行旧址", "汉口华俄道胜银行", "华俄道胜银行", "道胜银行", "宋庆龄汉口旧居", "宋庆龄旧居", "宋庆龄故居", "Russo Chinese Bank", "Former Russo-Chinese Bank Building", "Soong Ching-ling’s residence", "Soong Ching-ling", "Song Qingling"],
    prompts: ["residents", "style", "protect"],
    facts: [
      fact("where", "J", "第5项 · 汉口华俄道胜银行旧址地点", "沿江大道162号", "162 Yanjiang Ave"),
      fact("story name residents use", "J", "第5项 · 汉口华俄道胜银行旧址括注", "找宋庆龄在汉口的旧居，可以从银行的名字查起。江岸区名录把这座银行旧址和原宋庆龄汉口旧居列在同一条。", "Look up Soong Ching-ling’s former Hankou residence under a bank’s name. The district register identifies the former Russo-Chinese Bank as the same site."),
      fact("story style feature material", "W", "印刷页55 · 华俄道胜银行外墙", "留意外墙的灰色。文史文章特别记下了这栋楼外墙采用的清水水泥做法。", "Notice the grey façade. The historical account singles out the exposed cement finish on the outer walls."),
      fact("date start", "J", "第5项 · 汉口华俄道胜银行旧址时代栏", "建成年份暂无确切资料。名录只在时代栏标有 1927 年，未将其标为楼房竣工年。", "No confirmed year of construction is available here. The register’s date field says 1927 without identifying it as the completion year.", true),
      fact("protect", "J", "第5项 · 汉口华俄道胜银行旧址级别、公布时间", "在汉口近代建筑群条目下，区名录把该处的国家级文保公布时间记为 2019 年。", "Under the modern architectural group, the district register gives 2019 as the year of national designation for this site.")
    ]
  },
  {
    id: "foreign", zh: "汉口国民政府外交部旧址", en: "Former Foreign Ministry",
    aliases: ["江汉关监督公署", "外交部旧址", "原市档案馆大楼", "原武汉市档案馆", "汉口外交部旧址", "Former Ministry of Foreign Affairs", "Former Wuhan Archives Building", "Foreign Ministry", "Jianghan Customs Superintendent Office"],
    prompts: ["use", "archive", "protect"],
    facts: [
      fact("where", "J", "第41项 · 地点", "一元路5号", "5 Yiyuan Rd"),
      fact("story date use event", "V", "一元路档案馆建筑沿革", "沿着一元路回看这幢楼的用途，会碰到好几个机构。它最早是 1905 年建成的江汉关监督公署，1927 年武汉国民政府外交部又在这里办公。", "One address served several institutions. Built in 1905 for the Jianghan Customs Superintendent’s Office, it housed the Wuhan National Government’s Foreign Ministry in 1927."),
      fact("story archive opening reuse", "V", "档案馆开馆与迁址", "到了 1964 年 10 月，武汉市档案馆在一元路开馆。", "In October 1964, Wuhan Municipal Archives opened here on Yiyuan Road."),
      fact("story archive layout start", "F", "原武汉市档案馆大楼 · 两栋建筑", "市地方志办介绍，原档案馆共有两栋楼，其中始建于 1905 年的这一栋就是外交部旧址。", "The local chronicles office describes two buildings in the former archives complex. The one begun in 1905 was the former Foreign Ministry."),
      fact("protect", "V", "文保级别及城市地标", "2014 年 6 月它成为湖北省文物保护单位，2017 年入选第四批武汉城市地标。", "It became a provincial heritage site in June 2014 and joined the fourth group of Wuhan city landmarks in 2017.")
    ]
  },
  {
    id: "central", zh: "武汉中共中央机关旧址", en: "Former CPC Central Committee Offices",
    aliases: ["中共中央机关旧址", "中央机关旧址", "四民街旧址", "Former CPC Central Committee Site", "Former Central Committee Site", "CPC Central Committee Site", "CPC Central Committee Offices"],
    prompts: ["people", "style", "protect"],
    facts: [
      fact("where", "J", "第10项 · 地点", "胜利街163号（区文保名录）", "163 Shengli St (district register)"),
      fact("story event use people residents", "K", "武汉中共中央机关旧址 · 租用情况", "1927 年初，中共中央机关租用这里的两幢楼，供政治局常委会开会、秘书厅办公。周恩来、毛泽东、蔡和森、瞿秋白、陈独秀等人曾在此居住或工作。", "In early 1927 the CPC Central Committee rented two buildings for Politburo Standing Committee meetings and secretariat work. Zhou Enlai, Mao Zedong, Cai Hesen, Qu Qiubai and Chen Duxiu lived or worked here."),
      fact("story style layout feature area", "K", "武汉中共中央机关旧址 · 建筑形制", "正楼坐西朝东，红墙衬着红瓦，旁边还有副楼。旧址占地约 400 平方米，建筑面积超过 1140 平方米。", "The east-facing brick main house has red walls and red tiles, with a second building alongside it. The site covers about 400 square metres, with over 1,140 square metres of floor space."),
      fact("protect", "J", "第10项 · 级别、公布时间", "旧址在 2013 年列为全国重点文物保护单位。", "The site received national heritage protection in 2013.")
    ]
  },
  {
    id: "qu", zh: "瞿秋白旧居", en: "Qu Qiubai’s Residence",
    aliases: ["汉口中共中央宣传部旧址暨瞿秋白旧居", "汉口中共中央宣传部旧址", "中共中央宣传部旧址", "瞿秋白故居", "中宣部旧址", "辅义里27号", "Former CPC Publicity Department Site", "Qu Qiubai Former Residence", "Qu Qiubai Residence", "Qu Qiubai's Former Home"],
    prompts: ["use", "repair", "opening"],
    facts: [
      fact("where", "Q", "陈列馆所在门牌", "吉庆街126号，原辅义里27号", "126 Jiqing St, formerly 27 Fuyi Lane"),
      fact("story date event use residents people", "Q", "1927年办公与居住", "一个地址有两重身份。1927 年 3 月瞿秋白抵达武汉后，把辅义里 27 号用作中共中央宣传部的办公地点，也住在这里。", "One address served two purposes. After arriving in Wuhan in March 1927, Qu Qiubai used 27 Fuyi Lane both as the CPC Central Publicity Department office and as his home."),
      fact("story repair", "Q", "旧址考察与加固", "2009 至 2010 年间，经实地考察和专家论证，这处旧址得以确认。江岸区随后对房屋进行了加固与整修。", "A survey and specialist review in 2009–2010 identified the site. The district then reinforced and repaired the house."),
      fact("story opening reuse", "Q", "开馆仪式日期", "旧址陈列馆于 2016 年 1 月 29 日开馆，那天正是瞿秋白诞辰 117 周年。", "The exhibition hall opened on 29 January 2016, the 117th anniversary of Qu Qiubai’s birth."),
      fact("protect", "Q", "保护修缮段末", "旧址于 2013 年 5 月列入全国重点文物保护单位。", "It received national heritage protection in May 2013.")
    ]
  },
  {
    id: "xintai", zh: "俄商新泰茶厂水塔", en: "Xintai Tea Factory Water Tower",
    aliases: ["新泰茶厂水塔", "俄商茶厂水塔", "新泰水塔", "Xintai Water Tower", "Xintai Tea Factory"],
    prompts: ["where", "protect", "layout"],
    facts: [
      fact("where", "J", "第45项 · 地点", "兰陵路7-5号", "7-5 Lanling Rd"),
      fact("story period", "J", "第45项 · 名称和时代", "在兰陵路找这座老水塔，可以查“俄商新泰茶厂水塔”这个全名。区文保名录将它的时代记为 1876 年。", "Look for the water tower of the Russian-owned Xintai Tea Factory on Lanling Road. The district register dates it to 1876."),
      fact("story protect", "T", "新增六处省级文物保护单位", "2021 年，武汉新增的六处湖北省文物保护单位中，就有这座水塔。", "The tower was one of six Wuhan sites added to Hubei’s provincial heritage list in 2021."),
      fact("story layout feature", "T2", "附件 · 俄商新泰茶厂水塔保护范围", "省政府公报列出的保护对象，除了水塔本体，还包括水塔西南侧的附属建筑。", "The protected boundary in the provincial gazette covers the tower and an auxiliary building to its southwest.")
    ]
  },
  {
    id: "customs", zh: "江汉关大楼", en: "Jianghan Customs House", group: "nearby",
    aliases: ["江汉关", "江汉关博物馆", "江汉关钟楼", "武汉关", "Jianghan Pass", "Jianghan Customs Museum", "Jianghan Customs", "Hankow Customs House", "Wuhan Customs House"],
    prompts: ["clock", "height", "opening"],
    facts: [
      fact("where", "M", "江汉关博物馆地址", "沿江大道129号", "129 Yanjiang Ave"),
      fact("story date use", "C", "大楼落成百年与海关迁址", "江汉关因对外通商而设，这座海关大楼于 1924 年落成。2012 年武汉海关迁到别处办公。", "Foreign trade brought the customs service to Wuhan. The Customs House was completed in 1924, and Wuhan Customs moved out in 2012."),
      fact("height floors layout", "C", "主楼与钟楼层数、高度", "主楼有 4 层，钟楼有 5 层。报道给出的整座建筑高度为 45.85 米。", "The main block has four storeys and the clock tower five. The reported height of the whole building is 45.85 metres."),
      fact("story style columns material feature", "K", "江汉关大楼 · 建筑外观与柱廊", "这栋楼兼有希腊古典式和欧洲文艺复兴风格。东、西、北三面都有科林斯式花岗石廊柱，单是北面就有 8 根高 10 米的大柱。", "The design combines Greek classical and European Renaissance features. Granite Corinthian colonnades frame three sides, with eight 10-metre columns on the north face alone."),
      fact("story clock", "K", "江汉关大楼 · 钟楼与塔钟", "建钟楼主要是为了海关业务需要。塔钟从 1924 年 1 月 18 日开始运转，每天按时敲钟奏乐。", "The clock tower was built mainly for customs operations. Its clock began running on 18 January 1924, ringing and playing music at set times."),
      fact("opening reuse collection", "M", "江汉关博物馆 · 建馆和展览", "江汉关博物馆在 2015 年正式开放，常设展览包括钟楼的微缩复原展示。", "Jianghan Customs Museum opened in 2015. A scale reconstruction of the clock tower is among the permanent displays described in the museum profile."),
      fact("protect", "K", "江汉关大楼 · 文保批次", "江汉关大楼于 2001 年列入第五批全国重点文物保护单位。", "The Customs House entered the fifth group of nationally protected heritage sites in 2001.")
    ]
  },
  {
    id: "street", zh: "黎黄陂路", en: "Lihuangpi Road", group: "district",
    aliases: ["黎黄陂路历史文化街区", "黎黄陂路街区", "黎黄陂路步行街", "黎黄坡路", "黎黄陂", "夷玛街", "Lihuangpi Road Historic District", "Lihuangpi Rd", "Li Huangpi Road", "Lihuangpi", "Yima Street"],
    prompts: ["name", "length", "buildings"],
    facts: [
      fact("where", "R", "国家级旅游休闲街区 · 区位", "江岸区原汉口俄租界内", "Former Russian concession, Jiang’an District"),
      fact("story date start name", "L", "黎黄陂路始建与旧称", "黎黄陂路始建于 1900 年，早年聚居着俄国商人。当时它叫夷玛街，1946 年才正式定名为黎黄陂路。", "Laid out in 1900, this street was once home to Russian merchants. It was called Yima Street before officially becoming Lihuangpi Road in 1946."),
      fact("story length buildings feature", "L", "街头博物馆 · 长度与历史建筑", "沿这条 604 米的街道，保留了 17 栋历史建筑。银行、洋行、教堂和老民居都能在这里找到，这让整条路有了“街头博物馆”的称呼。", "Seventeen historic buildings survive along this 604-metre street. Banks, trading firms, churches and homes have earned it the nickname “street museum”."),
      fact("buildings", "R", "604米道路两侧旧址举例", "这里的老建筑包括华俄道胜银行旧址、俄国巡捕房旧址、巴公房子和万国医院旧址。", "The buildings include the former Russo-Chinese Bank, Russian police station, Bagong House and former International Hospital."),
      fact("story protect", "R", "国家级旅游休闲街区认定", "黎黄陂路历史文化街区于 2023 年入选第二批国家级旅游休闲街区。", "In 2023 Lihuangpi Road entered China’s second group of national tourism and leisure districts.")
    ]
  },
  {
    id: "xianan", zh: "咸安坊", en: "Xian’an Fang", group: "district",
    aliases: ["咸安坊里分", "咸安坊历史建筑", "咸安坊老街", "Xian'an Fang", "Xianan Fang", "Xian'an Lane", "Xian'an Fang Lilong"],
    prompts: ["date", "layout", "repair"],
    facts: [
      fact("where", "S", "咸安坊 · 所在路段", "南京路，胜利街与鄱阳街之间", "Nanjing Rd between Shengli St and Poyang St"),
      fact("story date start", "D", "进入百年老里份咸安坊 · 建造时间", "咸安坊从 1915 年开始修建，到 1933 年建成。", "Construction of Xian’an Fang began in 1915 and finished in 1933."),
      fact("story style layout use", "D", "进入百年老里份咸安坊 · 住宅形制", "沿着巷道看房子，能看出西式低层联排住宅的轮廓，走进院落又有中国传统四合院的布局。", "Seen from the lane, the houses form low Western-style terraces. The spaces inside draw on traditional Chinese courtyard homes."),
      fact("story feature door", "D", "咸安坊月亮门图注", "圆形的月亮门是辨认咸安坊的一处标志。", "The round moon gate is a distinctive feature of Xian’an Fang."),
      fact("name", "D", "文末 · 咸安坊三字所寄予的希望", "报道将“咸安坊”的寓意解释为盼大家都顺遂平安。", "The report interprets the name as a wish for peace and well-being for everyone."),
      fact("repair opening", "D", "进入百年老里份咸安坊 · 重新开放", "咸安坊在全面修缮后于 2022 年重新开放。", "The neighbourhood reopened in 2022 after extensive restoration."),
      fact("repair", "X", "咸安坊 · 修缮保留下来的细节", "天井的围墙、厢形山墙和墙上的界碑都在修缮中得到保留。", "Conservation work retained the courtyard walls, box-shaped gables and boundary markers set into the walls."),
      fact("protect", "D", "进入百年老里份咸安坊 · 保护沿革", "1993 年咸安坊列入武汉市优秀历史建筑，实行一级保护。2007 年又纳入旧城风貌保护范围。", "Wuhan granted the site Grade I historic building protection in 1993 and included it in its old-city conservation area in 2007.")
    ]
  }
];

const placeMap = Object.fromEntries(guidePlaces.map(place => [place.id, place]));
if (typeof module !== "undefined") module.exports = { guidePlaces, placeMap };
