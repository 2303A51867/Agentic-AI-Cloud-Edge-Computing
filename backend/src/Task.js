import mongoose from 'mongoose';
const schema=new mongoose.Schema({name:String,type:String,priority:String,dataSizeMb:Number,latencyRequirementMs:Number,memoryRequirementMb:Number,destination:String,status:String,decisionReason:String,decisionTrace:[mongoose.Schema.Types.Mixed],telemetry:mongoose.Schema.Types.Mixed,execution:mongoose.Schema.Types.Mixed,createdAt:{type:Date,default:Date.now},completedAt:Date},{versionKey:false});
export default mongoose.models.Task||mongoose.model('Task',schema);
