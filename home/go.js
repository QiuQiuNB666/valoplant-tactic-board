// 战术板以前就在根地址:老的分享链接、嵌入、准星链接原样转到 board/。放在 <head> 里最先跑
if (/[#&](s|ch)=/.test(location.hash) || /embed=1/.test(location.hash + location.search)) location.replace('board/' + location.search + location.hash);
