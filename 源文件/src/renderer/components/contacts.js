/**
 * PwC 联系人列表
 * 用于邮箱自动补全
 * 
 * 邮箱生成规则: "Vincent Y Feng" → "vincent.y.feng@cn.pwc.com"
 */

// 原始名单
const RAW_NAMES = `Lucy L Chen
Vincent Y Feng
Celia R Lin
Nancy X Wei
Erin XA Zhu
Andy K Liu
Patrick Ai
Heaven Fang
Joy Zhu
Key R Li
Kevin R Liang
Alicia W Chen
Yu Fu
Cale JB Chen
Han HB Yan
Elly X Ye
Vincent J Tang
Carol Y Zhou
Qisheng Yu
Winnie Di
Jason M Yan
Yue Ying
Tony YY Duan
Eva Wang
Aileen J Luo
Carrie Dong
Chris Tang
Jean Shen
Mu M Yang
Sarah WW Wang
Tony QA Chen
Joy Z Wang
Laura L Su
Lina L Wen
Yvett M Tian
Amy HY Wang
Angie A Huang
Christine YY Gao
Dave W Shang
Ellie YY Liu
Emma S Dong
Fiona S Tian
Jessica JQ Zhang
Jimmy Y Wan
Joey Z Tu
Josie Y Zhu
Judy W Zhao
Melissa Y Tian
Ningyue N Zhang
Clara Y Chi
John JA Zhang
Kiki J Li
Lucas X Lian
Michael ZA Huang
Robin S Si
Sabrina SA Xu
Sherry YG Wang
Shirley H Chen
Willow L Chen
William Xu
Kenny P Wu
Julie J Li
Catherine XB Wang
Cc Chen
Jennifer Z Zhang
Shuai S Zhang
Kevin Tsoi
Vincent Li
Cherry YM Huang
Hiroki HS Sasaki
Walter Guo
Katherine JY Lu
May Gao
Viola Xu
Grace Guo
Vivian A Zhang
Rachecl D Chen
Sophie L Chen
Cathy S Wen
Matthew Luo
Christine Yin
Elaine B Zhou
John J Zhou
Phil Y Fang
Gold Liang
Anna T Huang
April YB Li
Yucin Y Fang
Karine K Li
Christine J He
Hazel H Xiao
Braney XA Yu
Ivo M Li
Kerry J Li
Janet Y Zeng
Donny Zhao
Mary MA Ma
Kobe B Gu
Qizhi Q Chen
Yolanda ShenTu
Cary JA Chen
Karl Fu
Ella C Wang
Sophia S Xu
Julia Z Wang
Shirley J Ying
Yunqi Y Chen
Yifan Y Wu
Nancy W Zhu
Nora K Zheng
Martina CA Ma
Lous Y Zhao
Jane J Song
Yi YC Han
Zhelin Z Liang
Oliver C Chen
Qihui Q You
Ali MH Tse
Cecilia SK Lee
Peter B Brewin
Tiffany M Wu
Wengee W Poon
Brian MC Wong
Chi W Lam
Fred HP Lee
Lily XL Chen
Malcolm S Dmello
Marissa B Lin
Tom HT Cheng
Vivian WS Chan
Annie A Huang
Arthur SK Chan
Ben HY Lui
Fish WA Leung
Katie HY Lam
Kitty TK Leung
Matthew SK Leung
Ruichun R Zheng
Sylvia X Chen
William HA Chai
Agnes HB Tang
Andrew CB Chan
Connie SY Kwan
Fenning F Zhu
Ian WK Leung
Jessie JX Hu
Julia LL Ho
Matthew LY So
Mimi YT Lam
Owen Y Gao
Rachel SM Ching
Sarah KP Li
Steven PA Cheung
Tracy TQ He
Alan CL Tsang
Alvin CY Ngan
April CA Lam
Cherry CL Shum
Daniel HL Yip
Dave CP Lam
Elaine YL Huang
Elijah Y You
Gina YT Li
Jason KK Lam
Jeffrey KH So
Karen Z Yu
Linda Y Guo
Martha HA Ngai
Numaer NM Islam
Oscar CH Ho
Rachel HC Luk
Rain CA Cheng
Sakshi SA Vasudev
Sam WL Kong
Skylar Y Zhang
Yoyo PA Yeung
Garry Gao
Han Gong
Maya Y Chao
Spencer Chong
Jeff Yuan
Mei Gong
Paul Tang
Thinker X Chen
Silina S Zhong
John Bian
Jessica Yin
Kenny Sun
Jenny Ma
Vincent W Qin
Joyce Mei
Jie J Xu
Serena Z Shi
Albert Hao
Alina Yao
April Z Zhang
Brian Sun
Chris Choi
Claire FA Liu
Jason HL Li
Jenny YJ Zhan
Michael Leau
Nancy L Chen
Sharon Song
Stephen Y Wang
Vincent M Feng
Wendy WT Xue
Amy Y Zhong
Cara Geng
Harry ZN Qian
Jenny Jin
Jing J Feng
Joy Yao
Kathryn Z Wang
Michelle X Zhou
Mingchen M Piao
Roxy Chen
Sally S He
Zijun Z Sun
Agnes S Zhou
Angela Y Guo
Ashley Q Fu
Elaine C Deng
Elsie Q Wu
Jayna J Zhang
Jennie J Duan
Jiajun J Mei
Jim A Huang
Jing JB Zhang
Jingyi J He
Leaf Y Meng
Lucas J Wang
Lydia Y Ji
Nina N Ju
Sally YA Lu
Stella SC Chen
Tingting T Tu
Vicky YA Pan
William Z Ma
Wilson W Luan
Xuebing Cao
Yu Y Tan
Yue Y Le
Yuting YA Gu
Angela YC Wang
Bauer H Sun
Cathy Y Shi
Chris YA Wu
Evie Z Liu
Felisa F Fu
Frank D Qin
Jacky L Yang
Jiachen JC Chen
Kyle K Peng
Kyra M Zhu
Larry B Fan
Michael YA Li
Rachel L Zhou
Renee Y Zhu
Simon YC Liu
Sophie S Gan
Tony T Yang
Tori Y Shu
Yuxuan YC Wang
Zewen Z Gao
Zia Z Zhong
Qiong Q Zou
Pony D Zhou
Rhett Liu
Marc Li
Alex Xiang
Sam W Mao
Rachel Xie
Jenny Chen
Shirley Zhang
Carol SL Li
Steven SY Song
Maye DM Yuan
April Chen
Jackie JX Ye
Sally SA Li
Cecilia K Fu
Cindy X Pang
Cora S Guo
Godfrey G Zeng
Icey B Ye
Jane PA Wang
Jason J Du
Jeanie ZY Lei
Jessie L Cao
Ping PA Lin
Stella XA Chen
Suki S Chen
Winnie W Luo
Zoey J Zhou
Frida QA Fu
Henry HQ Sun
Iris XA Zhang
Jessica W Xing
Michele JA Jia
Yvette W Li
Hiro Y Gao
Sienna XA Zhao
Henry HP Zhu
Steven Su
Angela JA Yan
Ron Xu
Molly MA Li
Brane Su
Audrey X Fei
Jane P Wang
Roy Pu
Oliver H Long
Katherine MJ Ni
Lydia Gao
Johnson HA Zhao
Lily Yu
Moyo FY Zhao
Wan W Luo
Eric J Zhu
Minting Yu
Tina Y Liu
Shelly X Zhuang
Jason P Gao
Mirabella Y Hu
Ruby J Zhou
Abby Z Liu
Daili D Zeng
Joey Y Yuan
Kries Y Chen
Weiwei W Ye
Lily LA Zhou
Celia S Tao
Mila M Liang
Qing QA Liu
Wendy SY Wang
Paula Deng
Carina L Yang
Xiaoju X Pu
Roxie Y Xiang
Melody Y Fu
Jesscia Y Tan
Lacey X Guo
Xiangtian X Liao
Shushu S Qin
Alex J Luo
May Y Wang
Simin S Fan
Ying YC Zhang
Echo X Jiang
Aimo JA Feng
Yolanda YB Yang
LuDan L Zhang
Li LB Li
Cassie X Lu
Lily CA Zhao
Zhenhai Liu
Aarn H Kong
Lily C Jia
Hedy X Yuan
Kiki YA Liu
Yuval Y Zhang
Teresa Q Zhang
Haozhou HZ Liu
Rita J Deng
Roxy M Maimaiti
Tracy XA Zhang
Lei L Dai
Katrina YA Wang
Dawn XA Zhang
Berlin Y Du
Cherry Lv
Shawn WB Xiao
Aurora Y Zhang
Emma H Yang`;

/**
 * 将名字转换为邮箱地址
 * "Vincent Y Feng" → "vincent.y.feng@cn.pwc.com"
 */
function nameToEmail(name) {
  if (!name) return '';
  
  // 处理名字：转小写，用点号连接
  const parts = name.trim().split(/\s+/);
  const emailPrefix = parts.map(p => p.toLowerCase()).join('.');
  
  return `${emailPrefix}@cn.pwc.com`;
}

/**
 * 生成联系人列表
 */
function generateContacts() {
  const names = RAW_NAMES.split('\n')
    .map(n => n.trim())
    .filter(n => n.length > 0);
  
  // 去重
  const uniqueNames = [...new Set(names)];
  
  return uniqueNames.map(name => ({
    name: name,
    email: nameToEmail(name),
    // 用于搜索的拼音首字母（简化版，只取首字母）
    searchKey: name.toLowerCase()
  }));
}

// 导出联系人列表
const CONTACTS = generateContacts();

export { CONTACTS, nameToEmail, RAW_NAMES };
export default CONTACTS;