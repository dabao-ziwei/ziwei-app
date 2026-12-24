import { createWorker, OEM, PSM } from 'tesseract.js';
self.onmessage=async(event:MessageEvent<Blob>)=>{
  let worker:Awaited<ReturnType<typeof createWorker>>|undefined;
  try {
    worker=await createWorker(['chi_tra','chi_sim','eng'],OEM.LSTM_ONLY,{
      workerPath:'/ocr/worker.min.js',corePath:'/ocr/core',langPath:'/ocr/lang',workerBlobURL:false,
      logger:m=>self.postMessage({progress:Math.round((m.progress||0)*100),status:m.status}),
      errorHandler:()=>self.postMessage({error:'本機 OCR 資源載入或辨識失敗；請連線至本站載入資源後重試，不會上傳圖片'}),
    });
    await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
    const result=await worker.recognize(event.data);
    self.postMessage({text:result.data.text,confidence:result.data.confidence});
  } catch {self.postMessage({error:'本機 OCR 無法完成，請檢查裝置記憶體或改用更清楚的圖片'});}
  finally {await worker?.terminate();}
};
