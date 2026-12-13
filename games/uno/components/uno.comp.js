import { Components } from '../../../lib/comp/comp.js'
export class uno extends Components{
    static cardcnt = 0;
    static mapping = {
        "rev": `<i class="fa fa-refresh"></i>`,
        "ban": `<i class="fa fa-ban"></i>`,
        "any": `<i class="fa fa-star"></i>`,
        "":``
    }
    static{
        Components.register(uno);
    }
    make(props){
        let color = props["color"]||"black";
        let sign  = props["sign"]||"";
        let displaySign = ((isNaN(parseInt(sign)))?(uno.mapping[sign]):sign);
        if(Object.keys(props).includes("nohash")){
            return `<unocard style="--cardcolor: var(--${color});">${displaySign}</unocard>`;
        }
        let hash = Math.floor(2176782336*Math.random()).toString(36);
        return `<unocard style="--cardcolor: var(--${color});" onclick="choose('${hash}')" hash="${hash}">${displaySign}</unocard>`;
    }
}
