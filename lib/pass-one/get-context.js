import readline from 'readline';

export async function getContext(session) {
  // Already provided via --context flag
  if (session.context) {
    if (session.verbose) console.log(`[EP] Context: "${session.context}"`);
    return;
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const answer = await new Promise((resolve) => {
    const timeout = setTimeout(() => {
      rl.close();
      resolve('');
    }, 60000);

    rl.question(
      '\nWhat is the context for this recording? (Optional — press Enter to skip)\n' +
      'Example: "job interview for VP role", "podcast appearance", "board presentation"\n> ',
      (ans) => {
        clearTimeout(timeout);
        rl.close();
        resolve(ans.trim());
      }
    );
  });

  session.context = answer || null;
  if (session.verbose) {
    console.log(`[EP] Context: ${session.context || 'Not specified'}`);
  }
}
