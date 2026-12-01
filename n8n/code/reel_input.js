// after "Send audio" (and "Remove button"): the audio message id + the exact TTS text + the audio binary, for POST /scripts
const ME = 7994050999;
const sent = $('Send audio').all();
const oks = $('Audio ok?').all();
const jobs = $('Jobs').all().map(i => i.json);
return sent.map((item, i) => {
  const src = oks[i];
  const job = jobs.find(j => j.message_id === src.json.message_id) || {};
  const audioId = item.json.result?.message_id ?? item.json.message_id;
  return { json: { chat_id: ME, audio_message_id: audioId, script: String(job.text || '').replace(' <short pause>', '') }, binary: src.binary };
});
