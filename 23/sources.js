// 登记的是公开网页的发布平台与原题名。各段定位见 places.js。
const archive = {
  checked: "2026-12-21",
  sources: {
    J: {
      publisher: "武汉市江岸区人民政府",
      title: "江岸区文物保护单位名录",
      url: "https://www.jiangan.gov.cn/jaxxw/zfxxgk/fdzdgk/shgysy_41394/ggwhtyly/ggwhtyfw/202312/t20231215_2320835.shtml"
    },
    H: {
      publisher: "湖北省文化和旅游厅",
      title: "湖北省省级文物保护单位公布名录（1098处）",
      url: "https://wlt.hubei.gov.cn/bsfw/bmcxfw/wwbhdwml/202306/t20230625_4721281.shtml"
    },
    W: {
      publisher: "武汉市东西湖区人民政府 · 武汉文史资料 2026 年第 9 期",
      title: "翁多嘉《汉口优秀历史建筑的流韵重塑》",
      url: "https://www.dxh.gov.cn/YXLKG_16692/wszl/202611/P020261105352050199862.pdf#page=57"
    },
    T2: {
      publisher: "湖北省人民政府公报 · 2024 年第 5 号",
      title: "湖北省人民政府办公厅关于公布第八批湖北省文物保护单位和玉泉寺及铁塔、云梦楚王城遗址保护范围与建设控制地带的通知",
      url: "https://www.hubei.gov.cn/xxgk/gb/202404/W020240412574567775024.pdf#page=9"
    },
    B1: {
      publisher: "武汉市人民政府门户网站",
      title: "巴公房子复活记",
      url: "https://www.wuhan.gov.cn/sy/whyw/202205/t20220525_1976737.shtml"
    },
    B2: {
      publisher: "武汉市人民政府门户网站",
      title: "112岁巴公房子露出老底子“活起来”",
      url: "https://www.wuhan.gov.cn/zjwh/whly/202205/t20220524_1976148.shtml"
    },
    B3: {
      publisher: "武汉市人民政府门户网站",
      title: "百年巴公房子变身酒店对外开放 门窗上的五金构件专门定制",
      url: "https://www.wuhan.gov.cn/sy/whyw/202412/t20241206_2494358.shtml"
    },
    B4: {
      publisher: "武汉市人民政府门户网站",
      title: "“武汉是一座来了就不想走的城市”，全国大学生社会实践团Citywalk武汉成“城市推荐官”",
      url: "https://www.wuhan.gov.cn/sy/whyw/202503/t20250301_2542392.shtml"
    },
    F: {
      publisher: "武汉市地方志工作办公室",
      title: "汉口历史风貌区加速蝶变新生",
      url: "https://dfz.wuhan.gov.cn/szdt/whsdt/202203/t20220322_1943731.shtml"
    },
    G: {
      publisher: "武汉市人民政府门户网站",
      title: "古德寺：汉传佛教第一奇观",
      url: "https://www.wuhan.gov.cn/zjwh/whly/202506/t20250628_2602209.shtml"
    },
    A1: {
      publisher: "武汉市文化和旅游局",
      title: "八七会议会址纪念馆",
      url: "https://wlj.wuhan.gov.cn/zfxxgk/fdzdgknr/jgjj/zsdw/202008/t20200827_1437249.shtml"
    },
    A2: {
      publisher: "武汉市文化和旅游局",
      title: "百年建筑再现峥嵘岁月",
      url: "https://wlj.wuhan.gov.cn/zwgk_27/zwdt/xydt/202101/t20210125_1616677.shtml"
    },
    M: {
      publisher: "武汉市文化和旅游局",
      title: "江汉关博物馆（武汉国民政府旧址纪念馆、詹天佑故居博物馆）",
      url: "https://wlj.wuhan.gov.cn/zfxxgk/fdzdgknr/jgjj/zsdw/202008/t20200827_1437247.shtml"
    },
    P: {
      publisher: "武汉市江岸区人民政府",
      title: "十年以来的蝶变，百步之内的幸福， 尽在大江金岸！",
      url: "https://www.jiangan.gov.cn/jaxxw/jagk/zstz/zsdt/202210/t20221011_2055784.shtml"
    },
    O: {
      publisher: "武汉市江岸区人民政府",
      title: "关于“高水平建设长江左岸创意设计城，打造‘设计之都’核心区议案”办理工作情况的报告",
      url: "https://www.jiangan.gov.cn/jaxxw/zfxxgk/fdzdgk/qtzdgknr/zczxjlsqk/202012/t20201230_1585478.shtml"
    },
    D: {
      publisher: "武汉市人民政府门户网站",
      title: "江岸人间烟火 诗意栖居",
      url: "https://www.wuhan.gov.cn/sy/tswh/202508/t20250801_2628420.shtml"
    },
    P2: {
      publisher: "武汉市人民政府门户网站",
      title: "光明网：走出围墙走上舞台，让文物“活”进人们日常生活",
      url: "https://www.wuhan.gov.cn/sy/kwh/202606/t20260609_2775419.shtml"
    },
    K: {
      publisher: "武汉市文化和旅游局",
      title: "看！武汉十大“镇馆之宝”的前世今生",
      url: "https://wlj.wuhan.gov.cn/zwgk_27/zwdt/xydt/202305/t20230518_2202491.shtml"
    },
    C: {
      publisher: "武汉市人民政府门户网站",
      title: "中国新闻网：武汉江汉关大楼落成百年",
      url: "https://www.wuhan.gov.cn/sy/kwh/202401/t20240122_2347703.shtml"
    },
    L: {
      publisher: "武汉市人民政府门户网站",
      title: "《中国日报》跨版聚焦！江岸被世界看见",
      url: "https://www.wuhan.gov.cn/sy/kwh/202607/t20260706_2817301.shtml"
    },
    Q: {
      publisher: "武汉市江岸区人民政府",
      title: "“汉口中共中央宣传部旧址暨瞿秋白旧居”陈列馆开馆",
      url: "https://www.jiangan.gov.cn/jaxxw/jazx/jayw_1/201607/t20160715_807928.shtml"
    },
    T: {
      publisher: "武汉市文化和旅游局",
      title: "武汉市新增6处省级文物保护单位",
      url: "https://wlj.wuhan.gov.cn/whly/wbsy/202112/t20211227_1882211.shtml"
    },
    D2: {
      publisher: "武汉市人民政府门户网站",
      title: "拐个弯走进老武汉！天声街，该你上场了",
      url: "https://www.wuhan.gov.cn/sy/whyw/202405/t20240519_2404215.shtml"
    },
    D3: {
      publisher: "武汉市人民政府门户网站",
      title: "头部城市，开始比“旧”",
      url: "https://www.wuhan.gov.cn/zjwh/whrw/202611/t20261127_2885860.shtml"
    },
    X: {
      publisher: "武汉市人民政府门户网站",
      title: "抬个庄！快来这场说走就走的江岸上新之旅",
      url: "https://www.wuhan.gov.cn/sy/whyw/202305/t20230510_2198424.shtml"
    },
    V: {
      publisher: "武汉市公安局",
      title: "武汉市档案馆迁址后湖",
      url: "https://gaj.wuhan.gov.cn/zwgk_12/zcfg/tzgg/202001/t20200108_659233.html"
    },
    S: {
      publisher: "武汉市城市管理执法委员会",
      title: "武汉城管文旅联合推荐10处特色“打卡地”",
      url: "https://cgw.wuhan.gov.cn/zzzq/zzzq_cgxw/202509/t20250912_2646932.shtml"
    },
    U: {
      publisher: "武汉市农业农村局",
      title: "对市政协十四届四次会议第20250543号提案的答复",
      url: "https://nyncj.wuhan.gov.cn/zwgk_25/fdzdgknr/jytabl/202509/t20250930_2655962.html"
    },
    R: {
      publisher: "武汉市人民政府门户网站",
      title: "武汉一年两条街区获评国家级旅游休闲街",
      url: "https://www.wuhan.gov.cn/sy/whyw/202311/t20231108_2297078.shtml"
    }
  }
};

if (typeof module !== "undefined") module.exports = archive;
