import net from "node:net";

// You can use print statements as follows for debugging, they'll be visible when running tests.
console.log("Logs from your program will appear here!");

const server = net.createServer((socket) => {
  socket.on("data", (data) => {
    const request = data.toString().split("\r\n");
    const [, route] = request[0].split(" ");

    const paths = route.split("/");
    const pathDomain = paths[1] ?? "/";
    const pathContent = paths[2] ?? "";

    if (pathContent !== "") {
      socket.write(
        `HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: ${pathContent.length}\r\n\r\n${pathContent}`
      );
    } else if (pathDomain === "/" || route === "/") {
      socket.write("HTTP/1.1 200 OK\r\n\r\n");
    } else {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
    }
  });

  socket.on("close", () => {
    socket.end();
  });
});

server.listen(4221, "localhost");
