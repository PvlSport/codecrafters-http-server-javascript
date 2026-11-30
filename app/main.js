import net from "node:net";

// You can use print statements as follows for debugging, they'll be visible when running tests.
console.log("Logs from your program will appear here!");

const server = net.createServer((socket) => {
  socket.on("data", (data) => {
    const [, path] = data.toString().split(" ");
    const responseStatus = path === "/" ? "200 OK" : "404 Not Found";

    socket.write(`HTTP/1.1  ${responseStatus}\r\n\r\n`);
  });

  socket.on("close", () => {
    socket.end();
  });
});

server.listen(4221, "localhost");
