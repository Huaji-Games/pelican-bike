import Phaser from 'phaser';
import {sceneryFrame} from '@pelicant/shared';

/** Twelve pre-rendered frames: the runtime only swaps textures at 8fps. */
export class SceneryLoop {
  private static nextId=0;
  private readonly keys:string[]=[];
  private readonly image:Phaser.GameObjects.Image;
  private time=0;
  private frame=0;
  constructor(private scene:Phaser.Scene,parent:Phaser.GameObjects.Container,kind:'beach'|'forest',width:number,height:number){
    const w=640,h=400,id=SceneryLoop.nextId++;
    const g=scene.add.graphics().setVisible(false);
    for(let frame=0;frame<12;frame++){
      g.clear();const phase=frame*Math.PI*2/12;
      if(kind==='beach'){
        for(let i=0;i<5;i++){
          const x=i*151-60+Math.sin(phase)*24,y=45+(i%3)*18;
          g.fillStyle(0xffffff,.68).fillEllipse(x,y,110,22).fillEllipse(x+20,y-9,65,27);
          g.fillEllipse(x-850,y,110,22).fillEllipse(x+850,y,110,22);
        }
        for(let row=0;row<8;row++){
          const y=170+row*12+Math.sin(phase+row*.7)*3;
          g.lineStyle(1.5,0xeaffff,.25+Math.sin(phase+row)*.09);
          for(let col=-1;col<7;col++){const x=col*125+Math.sin(phase+row*.8)*18;g.lineBetween(x,y,x+65,y);}
        }
        g.lineStyle(5,0xe5fff2,.6);g.beginPath();
        for(let x=0;x<=w;x+=12){const y=Math.min(287,410/height*h)+Math.sin(x*.022+phase)*5+Math.sin(phase)*6;if(x===0)g.moveTo(x,y);else g.lineTo(x,y);}g.strokePath();
        for(let i=0;i<3;i++){const x=100+i*170,y=85+i%2*18;g.lineStyle(2,0x356e87,.7);g.lineBetween(x-6,y+Math.sin(phase+i)*3,x,y);g.lineBetween(x,y,x+6,y+Math.sin(phase+i)*3);}
      }else{
        g.fillStyle(0xfff7b8,.035+(Math.sin(phase)+1)*.018);
        for(let i=0;i<5;i++)g.fillTriangle(i*150+30,0,i*150+60,0,i*150-30+Math.sin(phase)*12,h);
        for(let i=0;i<22;i++){
          const x=(i*79)%w+Math.sin(phase+i*.8)*22,y=70+(i*43)%260+Math.cos(phase+i*.7)*17;
          g.fillStyle(i%3?0xb8d779:0xf8e9a2,.42).fillEllipse(x,y,7,3);
        }
        for(let i=0;i<16;i++){
          const x=i*45,y=Math.min(h-10,420/height*h),sway=Math.sin(phase+i*.4)*8;
          g.lineStyle(3,0x3c864c,.7).lineBetween(x,y,x+sway,y-40);
          g.fillStyle(0x5c9a52,.55).fillEllipse(x+sway-5,y-23,22,8).fillEllipse(x+sway+7,y-36,19,7);
        }
      }
      const key='scenery-loop-'+id+'-'+frame;g.generateTexture(key,w,h);this.keys.push(key);
    }
    g.destroy();this.image=scene.add.image(0,0,this.keys[0]!).setOrigin(0).setDisplaySize(width,height);parent.add(this.image);
  }
  update(delta:number):void {this.time+=Math.min(delta,100);const frame=sceneryFrame(this.time);if(frame!==this.frame){this.frame=frame;this.image.setTexture(this.keys[frame]!);}}
  destroy():void {this.image.destroy();for(const key of this.keys)this.scene.textures.remove(key);}
}
