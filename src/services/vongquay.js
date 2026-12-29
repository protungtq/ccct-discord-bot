'use strict';
// 0.1.26: vòng quay may mắn 1 lần/ngày (giờ VN), XP hoặc giftcode VONGQUAY.
const db=require('../database');const {todayVN}=require('../utils');const giftcode=require('./giftcode');
const PRIZES=[{type:'xp',amount:10,weight:35},{type:'xp',amount:20,weight:30},{type:'xp',amount:50,weight:20},{type:'xp',amount:100,weight:10},{type:'giftcode',weight:5}];
function pickPrize(rand){let r=(rand===undefined?Math.random():rand)*100;for(const x of PRIZES){if(r<x.weight)return x;r-=x.weight;}return PRIZES[0];}
function spin(userId,roleIds,rand){const rec=db.user(userId);const today=todayVN();if(rec.lastSpinDate===today)return{ok:false,reason:'da-quay'};rec.lastSpinDate=today;const prize=pickPrize(rand);if(prize.type==='giftcode'){const c=giftcode.claim(userId,'VONGQUAY',roleIds);if(c.ok){db.save();return{ok:true,type:'giftcode',code:c.code};}db.save();return{ok:true,type:'xp',amount:50,fallbackGiftcode:true};}db.save();return{ok:true,type:'xp',amount:prize.amount};}
module.exports={PRIZES,pickPrize,spin};
