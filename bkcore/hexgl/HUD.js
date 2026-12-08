/*
 * VANTA 鈥?HUD
 * 鍩轰簬 HexGL HUD锛圱hibaut 'BKcore' Despoulain锛孋C BY-NC 3.0锛夋敼閫狅細
 * 鏁板瓧涓庢潯褰㈡敼鐢ㄥ搧鐗岄厤鑹诧紝閫熷害鏉″彔鍔犲搧鐗岀传锛屾姢鐩炬潯鍙犲姞鍐拌摑銆? */

var bkcore = bkcore || {};
bkcore.hexgl = bkcore.hexgl || {};

bkcore.hexgl.HUD = function(opts)
{
	var self = this;

	this.visible = true;
	this.messageOnly = false;

	this.width = opts.width;
	this.height = opts.height;

	this.canvas = document.createElement('canvas');

	// HUD 也按物理像素绘制，否则文字和速度条同样发虚
	this.dpr = Math.min(window.devicePixelRatio || 1, 2);
	this.canvas.width = Math.round(this.width * this.dpr);
	this.canvas.height = Math.round(this.height * this.dpr);

	this.ctx = this.canvas.getContext('2d');
	this.ctx.scale(this.dpr, this.dpr);
	this.ctx.textAlign = "center";

	this.bg = opts.bg;

	this.fgspeed = opts.speed;

	this.fgshield = opts.shield;

	this.speedFontRatio = 24;
	this.speedBarRatio = 2.91;
	this.shieldFontRatio = 64;
	this.shieldBarYRatio = 34;
	this.shieldBarWRatio = 18.3;
	this.shieldBarHRatio = 14.3;
	this.timeMarginRatio = 18;
	this.timeFontRatio = 19.2;

	this.font = opts.font || "Arial";

	/* ---- 鍝佺墝閰嶈壊 ---- */
	var brandCss = (window.YG && window.YG.css) || {};
	this.accent = brandCss.signal || "#8b5cf6";
	this.accentIce = brandCss.ice || "#7ee0ff";
	this.ink = "rgba(239, 234, 247, 0.95)";
	this.inkDim = "rgba(239, 234, 247, 0.46)";
	this.speedTint = 0.55;
	this.shieldTint = 0.42;

	this.time = "";

	this.message = "";
	this.previousMessage = "";
	this.messageTiming = 0;
	this.messagePos = 0.0;
	this.messagePosTarget = 0.0;
	this.messagePosTargetRatio = 12;
	this.messageA = 1.0;
	this.messageAS = 1.0;
	this.messageDuration = 2*60;
	this.messageDurationD = 2*60;
	this.messageDurationS = 30;
	this.messageYRatio = 34;
	this.messageFontRatio = 10;
	this.messageFontRatioStart = 6;
	this.messageFontRatioEnd = 10;
	/* 姹夊瓧姣?Bebas 绐勪綋瀹藉緱澶氾紝鍚屽瓧鍙蜂細鎾戞弧灞忥紝涓枃鎸夋瘮渚嬬缉 */
	this.messageScale = (window.YG && YG.lang === 'zh') ? 0.58 : 1;
	this.messageFontLerp = 0.4;
	this.messageLerp = 0.4;
	this.messageFontAlpha = 0.8;

	this.lapMarginRatio = 14;
	this.lap = "";
	this.lapSeparator = "/";

	this.timeSeparators = ["","'", "''",""];

	this.step = 0;
	this.maxStep = 2;
};

bkcore.hexgl.HUD.prototype.resize = function(w, h)
{
	this.width = w;
	this.height = h;
	this.dpr = Math.min(window.devicePixelRatio || 1, 2);
	this.canvas.width = Math.round(w * this.dpr);
	this.canvas.height = Math.round(h * this.dpr);
	// 改 canvas 尺寸会重置变换，必须重新 scale
	this.ctx.scale(this.dpr, this.dpr);
	this.ctx.textAlign = "center";
}

bkcore.hexgl.HUD.prototype.display = function(msg, duration)
{
	this.messageTiming = 0;

	if(this.message != "")
	{
		this.messageA = this.messageFontAlpha;
		this.messagePos = 0.0;
		this.messagePosTarget = this.width/this.messagePosTargetRatio;
		this.previousMessage = this.message;
	}

	this.messageFontRatio = this.messageFontRatioStart;
	this.messageAS = 0.0;
	this.message = msg;
	this.messageDuration = duration == undefined ? this.messageDurationD : duration*60;
}

bkcore.hexgl.HUD.prototype.updateLap = function(current, total)
{
	this.lap = current + this.lapSeparator + total;
}

bkcore.hexgl.HUD.prototype.resetLap = function()
{
	this.lap = "";
}

bkcore.hexgl.HUD.prototype.updateTime = function(time)
{
	this.time = this.timeSeparators[0] + time.m + this.timeSeparators[1] + time.s + this.timeSeparators[2] + time.ms + this.timeSeparators[3];
}

bkcore.hexgl.HUD.prototype.resetTime = function()
{
	this.time = "";
}

/* 鍦ㄥ凡瑁佸垏鐨勫舰鐘朵笂鍙犱竴灞傝壊锛屼繚鐣欒创鍥炬槑鏆楃粨鏋?*/
bkcore.hexgl.HUD.prototype.tint = function(color, alpha)
{
	this.ctx.globalCompositeOperation = "source-atop";
	this.ctx.globalAlpha = alpha;
	this.ctx.fillStyle = color;
	this.ctx.fillRect(0, 0, this.width, this.height);
	this.ctx.globalAlpha = 1;
	this.ctx.globalCompositeOperation = "source-over";
}

bkcore.hexgl.HUD.prototype.update = function(speed, speedRatio, shield, shieldRatio)
{
	var SCREEN_WIDTH = this.width;
	var SCREEN_HEIGHT = this.height;

	var SCREEN_HW = SCREEN_WIDTH / 2;
	var SCREEN_HH = SCREEN_HEIGHT / 2;

	if(!this.visible)
	{
		this.ctx.clearRect(0 , 0 , SCREEN_WIDTH , SCREEN_HEIGHT);
		return;
	}

	var w = this.bg.width;
	var h = this.bg.height;
	var r = h/w;
	var nw = SCREEN_WIDTH;
	var nh = nw*r;
	var oh = SCREEN_HEIGHT - nh;
	var o = 0;
	//speedbar
	var ba = nh;
	var bl = SCREEN_WIDTH/this.speedBarRatio;
	var bw = bl * speedRatio;
	//shieldbar
	var sw = SCREEN_WIDTH/this.shieldBarWRatio;
	var sho = SCREEN_WIDTH/this.shieldBarHRatio;
	var sh = sho*shieldRatio;
	var sy = (SCREEN_WIDTH/this.shieldBarYRatio)+sho-sh;


	if(this.step == 0)
	{
		this.ctx.clearRect(0 , oh , SCREEN_WIDTH , nh);

		if(!this.messageOnly)
		{
			this.ctx.drawImage(this.bg, o, oh, nw, nh);

			this.ctx.save();
			this.ctx.beginPath();
			this.ctx.moveTo(bw+ba+SCREEN_HW, oh);
			this.ctx.lineTo(-(bw+ba)+SCREEN_HW, oh);
			this.ctx.lineTo(-bw+SCREEN_HW, SCREEN_HEIGHT);
			this.ctx.lineTo(bw+SCREEN_HW, SCREEN_HEIGHT);
			this.ctx.lineTo(bw+ba+SCREEN_HW, oh);
			this.ctx.clip();
			this.ctx.drawImage(this.fgspeed, o, oh, nw, nh);
			this.tint(this.accent, this.speedTint);
			this.ctx.restore();

			this.ctx.save();
			this.ctx.beginPath();
			this.ctx.moveTo(-sw+SCREEN_HW, oh+sy);
			this.ctx.lineTo(sw+SCREEN_HW, oh+sy);
			this.ctx.lineTo(sw+SCREEN_HW, oh+sh+sy);
			this.ctx.lineTo(-sw+SCREEN_HW, oh+sh+sy);
			this.ctx.lineTo(-sw+SCREEN_HW, oh+sh);
			this.ctx.clip();
			this.ctx.drawImage(this.fgshield, o, oh, nw, nh);
			this.tint(this.accentIce, this.shieldTint);
			this.ctx.restore();

			// SPEED
			this.ctx.font = (SCREEN_WIDTH/this.speedFontRatio)+"px "+this.font;
			this.ctx.fillStyle = this.ink;
			this.ctx.fillText(speed, SCREEN_HW, SCREEN_HEIGHT - nh*0.57);

			// SHIELD
			this.ctx.font = (SCREEN_WIDTH/this.shieldFontRatio)+"px "+this.font;
			this.ctx.fillStyle = this.inkDim;
			this.ctx.fillText(shield, SCREEN_HW, SCREEN_HEIGHT - nh*0.44);
		}
	}
	else if(this.step == 1)
	{
		this.ctx.clearRect(0 , 0 , SCREEN_WIDTH , oh);

		// TIME
		if(this.time != "")
		{
			this.ctx.font = (SCREEN_WIDTH/this.timeFontRatio)+"px "+this.font;
			this.ctx.fillStyle = this.ink;
			this.ctx.fillText(this.time, SCREEN_HW, SCREEN_WIDTH/this.timeMarginRatio);
		}

		// LAPS
		if(this.lap != "")
		{
			this.ctx.font = (SCREEN_WIDTH/this.timeFontRatio)+"px "+this.font;
			this.ctx.fillStyle = this.accentIce;
			this.ctx.fillText(this.lap, SCREEN_WIDTH-SCREEN_WIDTH/this.lapMarginRatio, SCREEN_WIDTH/this.timeMarginRatio);
		}

		// MESSAGE
		var my = SCREEN_HH-SCREEN_WIDTH/this.messageYRatio;

		if(this.messageTiming > this.messageDuration+2000)
		{
			this.previousMessage = "";
			this.message = "";
			this.messageA = 0.0;
		}
		else if(this.messageTiming > this.messageDuration && this.message != "")
		{
			this.previousMessage = this.message;
			this.message = "";
			this.messagePos = 0.0;
			this.messagePosTarget = SCREEN_WIDTH/this.messagePosTargetRatio;
			this.messageA = this.messageFontAlpha;
		}

		if(this.previousMessage != "")
		{
			if(this.messageA < 0.001)
				this.messageA = 0.0;
			else
				this.messageA += (0.0 - this.messageA) * this.messageLerp;

			this.messagePos += (this.messagePosTarget - this.messagePos) * this.messageLerp;

			this.ctx.font = (SCREEN_WIDTH/this.messageFontRatioEnd*this.messageScale)+"px "+this.font;
			this.ctx.fillStyle = "rgba(239, 234, 247, "+this.messageA+")";
			this.ctx.fillText(this.previousMessage, SCREEN_HW, my+this.messagePos);
		}

		if(this.message != "")
		{
			if(this.messageTiming < this.messageDurationS)
			{
				this.messageAS += (this.messageFontAlpha - this.messageAS) * this.messageFontLerp;
				this.messageFontRatio += (this.messageFontRatioEnd - this.messageFontRatio) * this.messageFontLerp;
			}
			else
			{
				this.messageAS = this.messageFontAlpha;
				this.messageFontRatio = this.messageFontRatioEnd;
			}

			this.ctx.font = (SCREEN_WIDTH/this.messageFontRatio*this.messageScale)+"px "+this.font;
			this.ctx.fillStyle = "rgba(239, 234, 247, "+this.messageAS+")";
			this.ctx.fillText(this.message, SCREEN_HW, my);
		}
	}

	this.messageTiming++;

	this.step++;
	if(this.step == this.maxStep) this.step = 0;
}