// Wikimedia Commons，按原许可分发。缩放并转为 WebP，页面用 CSS 裁切显示。
const photos = {
  street: {
    title: "LiHuangPi Road，Wuhan，China.jpg", author: "Zhangmoon618", license: "CC BY-SA 3.0",
    terms: "https://creativecommons.org/licenses/by-sa/3.0",
    url: "https://commons.wikimedia.org/wiki/File:LiHuangPi_Road%EF%BC%8CWuhan%EF%BC%8CChina.jpg"
  },
  hsbc: {
    title: "HSBC building in Hankou 4.jpg", author: "Howchou", license: "CC BY-SA 3.0",
    terms: "https://creativecommons.org/licenses/by-sa/3.0",
    url: "https://commons.wikimedia.org/wiki/File:HSBC_building_in_Hankou_4.jpg"
  },
  foreign: {
    title: "Jian du gong shu 2.jpg", author: "Towerman", license: "CC BY-SA 3.0",
    terms: "https://creativecommons.org/licenses/by-sa/3.0",
    url: "https://commons.wikimedia.org/wiki/File:Jian_du_gong_shu_2.jpg"
  },
  xianan: {
    title: "咸安坊.jpg", author: "Towerman", license: "CC BY-SA 3.0",
    terms: "https://creativecommons.org/licenses/by-sa/3.0",
    url: "https://commons.wikimedia.org/wiki/File:%E5%92%B8%E5%AE%89%E5%9D%8A.jpg"
  },
  qu: {
    title: "汉口中共中央宣传部旧址.jpg", author: "霧島聖", license: "CC BY-SA 4.0",
    terms: "https://creativecommons.org/licenses/by-sa/4.0",
    url: "https://commons.wikimedia.org/wiki/File:%E6%B1%89%E5%8F%A3%E4%B8%AD%E5%85%B1%E4%B8%AD%E5%A4%AE%E5%AE%A3%E4%BC%A0%E9%83%A8%E6%97%A7%E5%9D%80.jpg"
  },
  central: {
    title: "武汉中共中央机关旧址.jpg", author: "霧島聖", license: "CC BY-SA 4.0",
    terms: "https://creativecommons.org/licenses/by-sa/4.0",
    url: "https://commons.wikimedia.org/wiki/File:%E6%AD%A6%E6%B1%89%E4%B8%AD%E5%85%B1%E4%B8%AD%E5%A4%AE%E6%9C%BA%E5%85%B3%E6%97%A7%E5%9D%80.jpg"
  },
  orthodox: {
    title: "Церковь в честь святого князя Александра Невского.jpg", author: "Kubelreiter", license: "CC BY-SA 4.0",
    terms: "https://creativecommons.org/licenses/by-sa/4.0",
    url: "https://commons.wikimedia.org/wiki/File:%D0%A6%D0%B5%D1%80%D0%BA%D0%BE%D0%B2%D1%8C_%D0%B2_%D1%87%D0%B5%D1%81%D1%82%D1%8C_%D1%81%D0%B2%D1%8F%D1%82%D0%BE%D0%B3%D0%BE_%D0%BA%D0%BD%D1%8F%D0%B7%D1%8F_%D0%90%D0%BB%D0%B5%D0%BA%D1%81%D0%B0%D0%BD%D0%B4%D1%80%D0%B0_%D0%9D%D0%B5%D0%B2%D1%81%D0%BA%D0%BE%D0%B3%D0%BE.jpg"
  },
  gude: {
    title: "古德寺圆通殿2023.4 (1).jpg", author: "ScareCriterion12", license: "CC0",
    terms: "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
    url: "https://commons.wikimedia.org/wiki/File:%E5%8F%A4%E5%BE%B7%E5%AF%BA%E5%9C%86%E9%80%9A%E6%AE%BF2023.4_(1).jpg"
  },
  customs: {
    title: "江汉关正立面侧向2023.4 (cropped).jpg", author: "ScareCriterion12", license: "CC0",
    terms: "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
    url: "https://commons.wikimedia.org/wiki/File:%E6%B1%9F%E6%B1%89%E5%85%B3%E6%AD%A3%E7%AB%8B%E9%9D%A2%E4%BE%A7%E5%90%912023.4_(cropped).jpg"
  },
  station: {
    title: "20240512-汉口大智门站-全览俯瞰.png", author: "Saigyouji-Noriko", license: "CC BY-SA 4.0",
    terms: "https://creativecommons.org/licenses/by-sa/4.0",
    url: "https://commons.wikimedia.org/wiki/File:20240512-%E6%B1%89%E5%8F%A3%E5%A4%A7%E6%99%BA%E9%97%A8%E7%AB%99-%E5%85%A8%E8%A7%88%E4%BF%AF%E7%9E%B0.png"
  },
  bank: {
    title: "20240526-华俄道胜银行旧址-正面.png", author: "Saigyouji-Noriko", license: "CC BY-SA 4.0",
    terms: "https://creativecommons.org/licenses/by-sa/4.0",
    url: "https://commons.wikimedia.org/wiki/File:20240526-%E5%8D%8E%E4%BF%84%E9%81%93%E8%83%9C%E9%93%B6%E8%A1%8C%E6%97%A7%E5%9D%80-%E6%AD%A3%E9%9D%A2.png"
  },
  bagong: {
    title: "20240526-巴公房子-正面.png", author: "Saigyouji-Noriko", license: "CC BY-SA 4.0",
    terms: "https://creativecommons.org/licenses/by-sa/4.0",
    url: "https://commons.wikimedia.org/wiki/File:20240526-%E5%B7%B4%E5%85%AC%E6%88%BF%E5%AD%90-%E6%AD%A3%E9%9D%A2.png"
  },
  pinghe: {
    title: "20240622 Former Site of Ping He Packaging Factory 03.jpg", author: "Windmemories", license: "CC BY-SA 4.0",
    terms: "https://creativecommons.org/licenses/by-sa/4.0",
    url: "https://commons.wikimedia.org/wiki/File:20240622_Former_Site_of_Ping_He_Packaging_Factory_03.jpg"
  },
  august: {
    title: "20240622 Site of the August 7 Conference 01.jpg", author: "Windmemories", license: "CC BY-SA 4.0",
    terms: "https://creativecommons.org/licenses/by-sa/4.0",
    url: "https://commons.wikimedia.org/wiki/File:20240622_Site_of_the_August_7_Conference_01.jpg"
  },
  zhan: {
    title: "20240622 Former Residence of Jeme Tien Yow 01.jpg", author: "Windmemories", license: "CC BY-SA 4.0",
    terms: "https://creativecommons.org/licenses/by-sa/4.0",
    url: "https://commons.wikimedia.org/wiki/File:20240622_Former_Residence_of_Jeme_Tien_Yow_01.jpg"
  }
};

if (typeof module !== "undefined") module.exports = photos;
