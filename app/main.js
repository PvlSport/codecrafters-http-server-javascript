import fs from "node:fs";
import net from "node:net";

// You can use print statements as follows for debugging, they'll be visible when running tests.
console.log("Logs from your program will appear here!");

const parseHeaders = (data) => {
  const headers = {};

  for (const row of data) {
    const [key, value] = row.split(": ");

    if (value) {
      headers[key] = value;
    }
  }

  return headers;
};

const getResponse = ({ path, command, args, headers, method, bodyPart }) => {
  let response;

  if (command === "echo") {
    response = `HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: ${args[0].length}\r\n\r\n${args}`;
  } else if (command === "user-agent") {
    response = `HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: ${headers["User-Agent"].length}\r\n\r\n${headers["User-Agent"]}`;
  } else if (command === "files") {
    const params = process.argv.slice(2);
    let directory = "/tmp/";

    if (params[0] === "--directory") {
      [, directory] = params;
    }

    const filePath = `${directory}${args}`;

    if (method === "POST") {
      fs.writeFileSync(filePath, bodyPart);

      return "HTTP/1.1 201 Created\r\n\r\n";
    }

    try {
      const data = fs.readFileSync(filePath).toString();
      response = `HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: ${data.length}\r\n\r\n${data}`;
    } catch {
      response = "HTTP/1.1 404 Not Found\r\n\r\n";
    }
  } else if (path === "/") {
    response = "HTTP/1.1 200 OK\r\n\r\n";
  } else {
    response = "HTTP/1.1 404 Not Found\r\n\r\n";
  }

  return response;
};

const server = net.createServer((socket) => {
  socket.on("data", (data) => {
    const [requestLine, ...rest] = data.toString().split("\r\n");
    const [headerPart, bodyPart] = (rest || []).split("\r\n\r\n");

    // method, path, protocol
    const [method, path] = requestLine.split(" ");
    const [, command, ...args] = path.split("/");

    const headers = parseHeaders(headerPart);
    const response = getResponse({
      method,
      path,
      command,
      args,
      headers,
      bodyPart,
    });

    socket.write(response);
  });

  socket.on("close", () => {
    socket.end();
  });
});

server.listen(4221, "localhost");
